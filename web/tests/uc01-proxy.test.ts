import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SetAll = (cookies: { name: string; value: string; options?: object }[], headers?: Record<string, string>) => void;

let claims: { sub?: string } | null = null;
let refreshedCookie: { name: string; value: string } | null = null;

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, opts: { cookies: { setAll: SetAll } }) => ({
    auth: {
      getClaims: async () => {
        if (refreshedCookie) opts.cookies.setAll([refreshedCookie], { "Cache-Control": "private, no-store" });
        return { data: { claims } };
      },
    },
  }),
}));

async function run(path: string, configured = true) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", configured ? "https://example.supabase.co" : "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", configured ? "sb_publishable_teste" : "");
  const { updateSession } = await import("../src/lib/supabase/proxy");
  return updateSession(new NextRequest(`http://localhost:3000${path}`));
}

const location = (res: Response) => (res.headers.get("location") ? new URL(res.headers.get("location")!).pathname : null);

describe("UC01: proxy das rotas", () => {
  beforeEach(() => {
    claims = null;
    refreshedCookie = null;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("visitante em qualquer rota protegida vai para /login", async () => {
    for (const path of ["/", "/materias", "/auth/signout", "/api/qualquer"]) {
      const res = await run(path);
      expect(res.status, path).toBe(307);
      expect(location(res), path).toBe("/login");
    }
  });

  it("visitante acessa só /login e o retorno do Google", async () => {
    for (const path of ["/login", "/auth/callback"]) {
      const res = await run(path);
      expect(res.status, path).toBe(200);
      expect(location(res), path).toBeNull();
    }
  });

  it("rota parecida com a pública não é pública", async () => {
    for (const path of ["/loginx", "/auth/callbackx", "/login-admin"]) {
      expect(location(await run(path)), path).toBe("/login");
    }
  });

  it("logado passa e, em /login, volta para a tela inicial", async () => {
    claims = { sub: "11111111-1111-1111-1111-111111111111" };
    expect((await run("/materias")).status).toBe(200);
    const res = await run("/login");
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/");
  });

  it("sem variáveis do Supabase ninguém passa do login (falha fechada)", async () => {
    claims = { sub: "11111111-1111-1111-1111-111111111111" };
    expect(location(await run("/", false))).toBe("/login");
    expect((await run("/login", false)).status).toBe(200);
  });

  it("o redirecionamento não perde o cookie renovado pelo Supabase", async () => {
    refreshedCookie = { name: "sb-teste-auth-token", value: "novo" };
    const res = await run("/");
    expect(location(res)).toBe("/login");
    expect(res.headers.get("set-cookie")).toContain("sb-teste-auth-token=novo");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});
