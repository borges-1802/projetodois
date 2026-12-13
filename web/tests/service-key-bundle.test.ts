import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CANARY_ENV, listFiles, scanForServiceKey } from "./bundle-scan";

// #70: a chave de serviço nunca pode ir para o navegador.

const SRC = join(__dirname, "..", "src");
const STATIC = join(__dirname, "..", ".next", "static");
const SERVER_APP = join(__dirname, "..", ".next", "server", "app");

// Em .next/server/app, tudo que não é JavaScript (html, rsc, meta, body...) é conteúdo servido ao navegador.
const sentToBrowser = (file: string) => !/\.(js|map|nft\.json)$/.test(file);

// Nomes das variáveis que guardam a chave de serviço (formato novo e antigo do Supabase).
const SERVICE_KEY_NAMES = /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|SERVICE_ROLE|sb_secret_/;

function sourceFiles(dir: string): string[] {
  return listFiles(dir).filter((f) => /\.(ts|tsx|js|jsx|mjs)$/.test(f));
}

describe("Segurança: chave de serviço só no servidor (código)", () => {
  it("todo arquivo que usa a chave de serviço importa server-only e não é componente de cliente", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      if (!SERVICE_KEY_NAMES.test(text)) continue;
      const name = relative(SRC, file);
      if (!/^\s*import\s+["']server-only["']/m.test(text)) offenders.push(`${name}: falta import "server-only"`);
      if (/^\s*["']use client["']/m.test(text)) offenders.push(`${name}: é componente de cliente`);
    }
    expect(offenders, `\n${offenders.join("\n")}\n`).toEqual([]);
  });

  it("nenhuma variável NEXT_PUBLIC_ carrega a chave de serviço (ela iria para o navegador)", () => {
    const offenders = sourceFiles(SRC)
      .filter((f) => /NEXT_PUBLIC_\w*(SERVICE|SECRET)/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("o .env.example não tem variável pública com nome de chave secreta", () => {
    const example = readFileSync(join(__dirname, "..", ".env.example"), "utf8");
    expect(example).not.toMatch(/NEXT_PUBLIC_\w*(SERVICE|SECRET)/);
  });
});

describe("Segurança: o scanner do pacote do navegador funciona", () => {
  // "Teste do teste": sem isso, o scanner poderia estar quebrado e o CI passaria em silêncio.
  const jwt = (role: string) =>
    ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role })).toString("base64url"), "assinaturafalsa123"].join(".");

  function withDir(files: Record<string, string>, fn: (dir: string) => void) {
    const dir = mkdtempSync(join(tmpdir(), "bundle-"));
    try {
      for (const [name, content] of Object.entries(files)) {
        mkdirSync(join(dir, name, ".."), { recursive: true });
        writeFileSync(join(dir, name), content);
      }
      fn(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("acha o canário, mesmo dentro de pasta aninhada", () => {
    withDir({ "chunks/a.js": 'var k="ci-canario-xyz";' }, (dir) => {
      expect(scanForServiceKey(dir, "ci-canario-xyz")).toEqual([{ file: join(dir, "chunks", "a.js"), kind: "canário" }]);
    });
  });

  it("acha chave no formato sb_secret_ e JWT com papel service_role", () => {
    withDir(
      { "a.js": 'x="sb_secret_abcdefghijklmnop";', "b.js": `y="${jwt("service_role")}";` },
      (dir) => {
        const kinds = scanForServiceKey(dir).map((l) => l.kind).sort();
        expect(kinds).toEqual(["jwt service_role", "sb_secret"]);
      },
    );
  });

  it("não acusa a chave publicável nem JWT de papel anon", () => {
    withDir(
      { "a.js": 'x="sb_publishable_abcdefghijklmnop";', "b.js": `y="${jwt("anon")}";`, "c.js": "z=1;" },
      (dir) => expect(scanForServiceKey(dir, "ci-canario-xyz")).toEqual([]),
    );
  });
});

// Só roda no CI, depois do build (BUNDLE_SCAN=1): o build usa um canário no lugar da chave de serviço.
describe.runIf(process.env.BUNDLE_SCAN)("Segurança: pacote do navegador do build", () => {
  it("o build existe e não contém a chave de serviço", () => {
    const canary = process.env[CANARY_ENV];
    expect(canary, `${CANARY_ENV} precisa estar definido no build do CI`).toBeTruthy();

    // Evita passar "no vazio": a pasta precisa existir e ter arquivos JavaScript.
    expect(statSync(STATIC).isDirectory()).toBe(true);
    const js = listFiles(STATIC).filter((f) => f.endsWith(".js"));
    expect(js.length, "nenhum .js em .next/static").toBeGreaterThan(0);
    expect(readdirSync(STATIC).length).toBeGreaterThan(0);

    const leaks = scanForServiceKey(STATIC, canary);
    expect(leaks.map((l) => `${relative(STATIC, l.file)} (${l.kind})`)).toEqual([]);
  });

  // Páginas pré-renderizadas (.html, .rsc, ...) também são enviadas ao navegador: um componente de servidor
  // que imprima a chave na tela a deixaria ali, fora de .next/static. Os .js de .next/server/app são código do
  // servidor e não vão ao navegador.
  it("as páginas pré-renderizadas também não contêm a chave de serviço", () => {
    const canary = process.env[CANARY_ENV];
    expect(canary, `${CANARY_ENV} precisa estar definido no build do CI`).toBeTruthy();

    const files = listFiles(SERVER_APP).filter(sentToBrowser);
    expect(files.some((f) => f.endsWith(".html")), "nenhuma página .html pré-renderizada encontrada").toBe(true);

    const leaks = scanForServiceKey(SERVER_APP, canary, sentToBrowser);
    expect(leaks.map((l) => `${relative(SERVER_APP, l.file)} (${l.kind})`)).toEqual([]);
  });
});
