import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signInWithOAuth = vi.fn();
let origin: string | null = null;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: async () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => (name === "origin" ? origin : null) }),
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));
// O redirect do Next interrompe a execução lançando uma exceção; o teste faz o mesmo.
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { signInWithOAuth } }),
}));

async function run(env: { nodeEnv: string; siteUrl?: string; origin?: string | null; configured?: boolean }) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", env.nodeEnv);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.configured === false ? "" : "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.configured === false ? "" : "sb_publishable_teste");
  if (env.siteUrl === undefined) vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined as unknown as string);
  else vi.stubEnv("NEXT_PUBLIC_SITE_URL", env.siteUrl);
  origin = env.origin ?? null;

  const { signInWithGoogle } = await import("../src/app/login/actions");
  try {
    await signInWithGoogle();
  } catch (e) {
    return (e as Error).message;
  }
  return "sem redirect";
}

describe("UC01: iniciar login com Google", () => {
  beforeEach(() => {
    signInWithOAuth.mockReset();
    signInWithOAuth.mockResolvedValue({ data: { url: "https://accounts.google.com/o/oauth2/auth" }, error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  const redirectTo = () => signInWithOAuth.mock.calls[0][0].options.redirectTo as string;

  it("usa a URL do site configurada e tira a barra do fim", async () => {
    const r = await run({ nodeEnv: "production", siteUrl: "https://app.exemplo.com/" });
    expect(r).toBe("REDIRECT:https://accounts.google.com/o/oauth2/auth");
    expect(redirectTo()).toBe("https://app.exemplo.com/auth/callback");
  });

  it("em produção sem URL do site (ou em branco) falha fechado, mesmo com Origin forjado", async () => {
    for (const siteUrl of [undefined, "", "   "]) {
      signInWithOAuth.mockClear();
      const r = await run({ nodeEnv: "production", siteUrl, origin: "https://evil.com" });
      expect(r, String(siteUrl)).toBe("REDIRECT:/login?error=auth");
      expect(signInWithOAuth).not.toHaveBeenCalled();
    }
  });

  it("em desenvolvimento sem URL configurada (ou em branco) usa o Origin", async () => {
    for (const siteUrl of [undefined, ""]) {
      signInWithOAuth.mockClear();
      await run({ nodeEnv: "development", siteUrl, origin: "http://localhost:3000" });
      expect(redirectTo(), String(siteUrl)).toBe("http://localhost:3000/auth/callback");
    }
  });

  it("a URL configurada vale mais que o Origin", async () => {
    await run({ nodeEnv: "development", siteUrl: "http://localhost:3000", origin: "https://evil.com" });
    expect(redirectTo()).toBe("http://localhost:3000/auth/callback");
  });

  it("sem Origin em desenvolvimento e sem URL configurada falha fechado", async () => {
    expect(await run({ nodeEnv: "development", origin: null })).toBe("REDIRECT:/login?error=auth");
    expect(signInWithOAuth).not.toHaveBeenCalled();
  });

  it("erro do Supabase volta ao login com erro", async () => {
    signInWithOAuth.mockResolvedValue({ data: { url: null }, error: new Error("falhou") });
    expect(await run({ nodeEnv: "production", siteUrl: "https://app.exemplo.com" })).toBe("REDIRECT:/login?error=auth");
  });

  it("sem Supabase configurado volta ao login sem chamar o provedor", async () => {
    expect(await run({ nodeEnv: "development", configured: false, origin: "http://localhost:3000" })).toBe("REDIRECT:/login");
    expect(signInWithOAuth).not.toHaveBeenCalled();
  });
});
