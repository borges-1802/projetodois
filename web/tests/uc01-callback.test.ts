import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
const signOut = vi.fn();
const rpc = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession, signOut }, rpc }),
}));

import { GET } from "@/app/auth/callback/route";

async function callback(query: string) {
  const res = await GET(new NextRequest(`http://localhost:3000/auth/callback${query}`));
  const location = new URL(res.headers.get("location")!);
  return { status: res.status, origin: location.origin, path: location.pathname + location.search };
}

describe("UC01: callback do login", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    exchangeCodeForSession.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: true, error: null });
  });

  it("e-mail liberado entra e vai para a tela inicial", async () => {
    const r = await callback("?code=abc123");
    expect(r.path).toBe("/");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc123");
    expect(signOut).not.toHaveBeenCalled();
  });

  it("erro devolvido pelo Supabase (hook recusou o e-mail) mostra sem acesso e não troca o código", async () => {
    const r = await callback("?error=access_denied&code=abc123");
    expect(r.path).toBe("/login?error=not_allowed");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("sem código ou com código inválido volta ao login sem chamar o Supabase", async () => {
    for (const query of ["", "?code=", `?code=${"x".repeat(513)}`]) {
      const r = await callback(query);
      expect(r.path, query).toBe("/login?error=auth");
    }
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("falha na troca do código volta ao login", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: new Error("invalid grant") });
    expect((await callback("?code=abc")).path).toBe("/login?error=auth");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("e-mail bloqueado depois de criado é deslogado e vê sem acesso", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const r = await callback("?code=abc");
    expect(r.path).toBe("/login?error=not_allowed");
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("se a conferência falhar, trata como bloqueado (falha fechada)", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("falhou") });
    const r = await callback("?code=abc");
    expect(r.path).toBe("/login?error=not_allowed");
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("parâmetro next é ignorado: nunca redireciona para fora do site", async () => {
    for (const next of ["//evil.com", "https://evil.com", "/\\evil.com"]) {
      const r = await callback(`?code=abc&next=${encodeURIComponent(next)}`);
      expect(r.origin, next).toBe("http://localhost:3000");
      expect(r.path, next).toBe("/");
    }
  });
});
