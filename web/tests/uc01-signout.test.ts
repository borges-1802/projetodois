import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// UC01 (#14): sair só por POST e só do próprio site. Sem banco: o Supabase é simulado.
const signOut = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signOut } }),
}));

import * as route from "@/app/auth/signout/route";
import { isSameOrigin } from "@/lib/security/origin";

const post = (headers: Record<string, string>) =>
  route.POST(new NextRequest("http://localhost:3000/auth/signout", { method: "POST", headers }));

describe("UC01: sair", () => {
  beforeEach(() => {
    signOut.mockReset();
    signOut.mockResolvedValue({ error: null });
  });

  it("só existe POST: GET e os outros métodos não saem da conta", () => {
    expect(Object.keys(route).sort()).toEqual(["POST"]);
  });

  it("ao sair, manda o aparelho apagar cache e armazenamento", async () => {
    const res = await post({ origin: "http://localhost:3000", host: "localhost:3000" });
    expect(res.headers.get("clear-site-data")).toBe('"cache", "storage"');
  });

  it("POST do próprio site encerra a sessão e vai para o login", async () => {
    const res = await post({ origin: "http://localhost:3000", host: "localhost:3000" });
    expect(res.status).toBe(303);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("POST de outro site, sem Origin ou com Origin inválido é recusado e não sai da conta", async () => {
    const cases: Record<string, string>[] = [
      { origin: "https://evil.com", host: "localhost:3000" },
      { origin: "http://localhost:3001", host: "localhost:3000" },
      { origin: "null", host: "localhost:3000" },
      { origin: "texto qualquer", host: "localhost:3000" },
      { host: "localhost:3000" },
    ];
    for (const headers of cases) {
      const res = await post(headers);
      expect(res.status, JSON.stringify(headers)).toBe(403);
    }
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("UC01: isSameOrigin", () => {
  const req = (headers: Record<string, string>) => new Request("http://localhost:3000/x", { method: "POST", headers });

  it("aceita só quando o host do Origin é o do site", () => {
    expect(isSameOrigin(req({ origin: "https://app.exemplo.com", host: "app.exemplo.com" }))).toBe(true);
    expect(isSameOrigin(req({ origin: "https://app.exemplo.com.evil.com", host: "app.exemplo.com" }))).toBe(false);
    expect(isSameOrigin(req({ origin: "https://evil.com", host: "app.exemplo.com" }))).toBe(false);
    expect(isSameOrigin(req({ host: "app.exemplo.com" }))).toBe(false);
  });
});
