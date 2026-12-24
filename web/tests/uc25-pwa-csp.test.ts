import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { needsIosInstallHint } from "@/lib/pwa/ios";
import { buildCsp } from "@/lib/security/csp";
import { config } from "@/proxy";

// UC25 (#48, #49, #52, #53): CSP, manifest, service worker e aviso do iPhone, sem navegador.

const prod = buildCsp("abc", { dev: false, supabaseUrl: "https://example.supabase.co" });
const directive = (policy: string, name: string) =>
  policy.split("; ").find((d) => d === name || d.startsWith(`${name} `)) ?? "";

describe("UC25: CSP (#53)", () => {
  it("em produção só roda script com o nonce, sem eval nem inline", () => {
    expect(directive(prod, "script-src")).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(directive(prod, "style-src")).toBe("style-src 'self' 'nonce-abc'");
    expect(prod).not.toContain("unsafe");
  });

  it("libera o Supabase, inclusive o WebSocket do Realtime, e nada de curinga", () => {
    expect(directive(prod, "connect-src")).toBe("connect-src 'self' https://example.supabase.co wss://example.supabase.co");
    expect(prod).not.toContain("*");
  });

  it("fecha objetos, base, moldura e formulários para fora", () => {
    expect(directive(prod, "object-src")).toBe("object-src 'none'");
    expect(directive(prod, "base-uri")).toBe("base-uri 'self'");
    expect(directive(prod, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(prod, "form-action")).toBe("form-action 'self' https://example.supabase.co https://accounts.google.com");
  });

  it("sem Supabase configurado a política continua válida", () => {
    const policy = buildCsp("abc", { dev: false, supabaseUrl: "" });
    expect(directive(policy, "connect-src")).toBe("connect-src 'self'");
  });

  it("o proxy deixa passar sem login o manifest e o service worker, e só eles", () => {
    const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
    for (const path of ["/sw.js", "/manifest.webmanifest", "/icons/icon-192.png"]) expect(matches(path), path).toBe(false);
    for (const path of ["/", "/hoje", "/juntos", "/sw.js.map", "/api/sw.json"]) expect(matches(path), path).toBe(true);
  });
});

describe("UC25: manifest e service worker (#48, #49)", () => {
  it("abre como app e tem os ícones 192 e 512", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    const sizes = m.icons!.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    for (const icon of m.icons!) expect(readFileSync(`public${icon.src}`).subarray(1, 4).toString()).toBe("PNG");
  });

  it("o cache só alcança arquivos estáticos", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain('const STATIC_PATHS = ["/_next/static/", "/icons/"];');
  });
});

describe("UC25: aviso de instalação no iPhone (#52)", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";

  it("aparece no iPhone e no iPad fora do app instalado", () => {
    expect(needsIosInstallHint(iphone, 5, false)).toBe(true);
    expect(needsIosInstallHint(mac, 5, false)).toBe(true);
  });

  it("não aparece instalado, no Mac nem no Android", () => {
    expect(needsIosInstallHint(iphone, 5, true)).toBe(false);
    expect(needsIosInstallHint(mac, 0, false)).toBe(false);
    expect(needsIosInstallHint("Mozilla/5.0 (Linux; Android 15) Chrome/130", 5, false)).toBe(false);
  });
});
