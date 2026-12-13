import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sslFor } from "./db";

// UC01 (#15): endurecimento da sessão, dos cabeçalhos e da conexão dos testes. Sem banco.
type Opts = { cookieOptions?: { secure?: boolean }; cookies: { setAll: (...args: never[]) => void } };
const created: Opts[] = [];

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: async () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_u: string, _k: string, opts: Opts) => {
    created.push(opts);
    return { auth: { getClaims: async () => ({ data: { claims: null } }) } };
  },
  createBrowserClient: (_u: string, _k: string, opts: Opts) => {
    created.push(opts);
    return {};
  },
}));

async function withEnv(nodeEnv: string) {
  created.length = 0;
  vi.resetModules();
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_teste");
}

afterEach(() => vi.unstubAllEnvs());

describe("UC01: cookies da sessão", () => {
  it("em produção os três clientes usam cookie secure", async () => {
    await withEnv("production");
    await (await import("../src/lib/supabase/server")).createClient();
    (await import("../src/lib/supabase/client")).createClient();
    await (await import("../src/lib/supabase/proxy")).updateSession(new NextRequest("http://localhost:3000/login"));

    expect(created).toHaveLength(3);
    for (const opts of created) expect(opts.cookieOptions?.secure).toBe(true);
  });

  it("em desenvolvimento o cookie não é secure (localhost usa HTTP)", async () => {
    await withEnv("development");
    await (await import("../src/lib/supabase/server")).createClient();
    expect(created[0].cookieOptions?.secure).toBe(false);
  });

  it("os cookies não sobrescrevem SameSite nem path da biblioteca", async () => {
    await withEnv("production");
    const { cookieOptions } = await import("../src/lib/supabase/env");
    expect(Object.keys(cookieOptions)).toEqual(["secure"]);
  });
});

describe("UC01: URL do site", () => {
  it("tira espaços e barras do fim", async () => {
    const { normalizeSiteUrl } = await import("../src/lib/supabase/env");
    expect(normalizeSiteUrl("https://app.exemplo.com/")).toBe("https://app.exemplo.com");
    expect(normalizeSiteUrl("  https://app.exemplo.com///  ")).toBe("https://app.exemplo.com");
    expect(normalizeSiteUrl("http://localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeSiteUrl(undefined)).toBe("");
    expect(normalizeSiteUrl(null)).toBe("");
  });
});

describe("UC01: cabeçalhos de segurança", () => {
  it("câmera, microfone e localização desligados", async () => {
    const config = (await import("../next.config")).default;
    const rules = await config.headers!();
    const headers = Object.fromEntries(rules.flatMap((r) => r.headers).map((h) => [h.key, h.value]));
    expect(headers["Permissions-Policy"]).toBe("camera=(), geolocation=(), microphone=()");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Strict-Transport-Security"]).toContain("max-age=");
  });
});

describe("testes de banco: certificado", () => {
  const remote = "postgresql://postgres.ref:senha@aws-0-sa-east-1.pooler.supabase.com:5432/postgres";

  it("banco local não usa SSL", () => {
    expect(sslFor("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).toBeUndefined();
    expect(sslFor("postgresql://postgres:postgres@localhost:54322/postgres")).toBeUndefined();
  });

  it("banco remoto sem certificado falha fechado, nunca desliga a verificação", () => {
    // "" (e não undefined): undefined ativaria o valor padrão, que lê a TEST_DATABASE_CA do ambiente.
    expect(() => sslFor(remote, "")).toThrow(/TEST_DATABASE_CA/);
  });

  it("certificado inexistente dá erro claro, não ENOENT", () => {
    expect(() => sslFor(remote, join(tmpdir(), "nao-existe", "ca.crt"))).toThrow(/TEST_DATABASE_CA/);
  });

  it("banco remoto com certificado confere o servidor", () => {
    const file = join(mkdtempSync(join(tmpdir(), "ca-")), "ca.crt");
    writeFileSync(file, "-----BEGIN CERTIFICATE-----\nTESTE\n-----END CERTIFICATE-----\n");
    const ssl = sslFor(remote, file);
    expect(ssl).toMatchObject({ rejectUnauthorized: true });
    expect(ssl?.ca).toContain("BEGIN CERTIFICATE");
  });
});
