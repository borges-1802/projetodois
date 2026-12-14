import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Sistema visual (web/DESIGN_SYSTEM.md): o tema escuro é a referência. Este teste lê os tokens de
// src/app/globals.css e falha se um valor mudar e quebrar o contraste ou as regras de tamanho.
// Sem banco e sem dependência: a conta do WCAG 2.x cabe em poucas linhas.

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

function block(selector: string) {
  const start = css.indexOf(`${selector} {`);
  const end = css.indexOf("\n}", start);
  return css.slice(start, end);
}

const rootBlock = block(":root");
const tokens = Object.fromEntries([...rootBlock.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6});/g)].map((m) => [m[1], m[2]]));
const t = (name: string) => {
  const value = tokens[name];
  if (!value) throw new Error(`token --${name} não encontrado em globals.css`);
  return value;
};

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const SURFACES = ["surface-page", "surface", "surface-inset"];
const TEXT_ON_SURFACE = [
  "ink",
  "ink-muted",
  "primary-text",
  "accent-text",
  "user-one-text",
  "user-two-text",
  "success-text",
  "warning-text",
  "danger-text",
];
const SUBJECTS = ["sky", "teal", "emerald", "lime", "amber", "orange", "coral", "slate"].map((s) => `subject-${s}`);

describe("design system: tema escuro", () => {
  it("é escuro por padrão e declara o color-scheme", () => {
    expect(rootBlock).toMatch(/color-scheme:\s*dark;/);
  });

  it("texto e cores de matéria têm 4,5:1 em toda superfície", () => {
    for (const surface of SURFACES) {
      for (const name of [...TEXT_ON_SURFACE, ...SUBJECTS]) {
        expect(contrast(t(name), t(surface)), `${name} em ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("texto sobre tint e sobre botão tem 4,5:1", () => {
    for (const who of ["user-one", "user-two", "success", "warning", "danger"]) {
      expect(contrast(t(`${who}-text`), t(`${who}-tint`)), `${who}-text em ${who}-tint`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(t("on-primary"), t("primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t("on-accent"), t("accent"))).toBeGreaterThanOrEqual(4.5);
  });

  it("ink e ink-muted têm 4,5:1 sobre os tints das identidades (tela Dois lados)", () => {
    for (const tint of ["user-one-tint", "user-two-tint"]) {
      for (const name of ["ink", "ink-muted"]) {
        expect(contrast(t(name), t(tint)), `${name} em ${tint}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("borda forte, foco, identidades e primary-text (contorno e ícone) têm 3:1 em page e surface", () => {
    for (const surface of ["surface-page", "surface"]) {
      for (const name of ["line-strong", "focus", "primary-text", "user-one", "user-two", "accent"]) {
        expect(contrast(t(name), t(surface)), `${name} em ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("primary cheio NÃO serve de contorno sobre surface (use primary-text); registra o limite conhecido", () => {
    expect(contrast(t("primary"), t("surface"))).toBeLessThan(3);
  });

  it("a escada de elevação clareia a cada nível", () => {
    expect(luminance(t("surface-page"))).toBeLessThan(luminance(t("surface")));
    expect(luminance(t("surface"))).toBeLessThan(luminance(t("surface-inset")));
  });

  it("theme-color do PWA é o fundo da página", () => {
    const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
    expect(layout.toLowerCase()).toContain(`themecolor: "${t("surface-page").toLowerCase()}"`);
  });
});

describe("design system: tipografia", () => {
  const px = (name: string) => {
    const m = css.match(new RegExp(`--text-${name}:\\s*([0-9.]+)rem;`));
    if (!m) throw new Error(`--text-${name} não encontrado`);
    return parseFloat(m[1]) * 16;
  };

  it("corpo nunca abaixo de 15px e legenda nunca abaixo de 13px", () => {
    for (const name of ["body", "body-strong", "body-lg"]) expect(px(name), name).toBeGreaterThanOrEqual(15);
    expect(px("caption")).toBeGreaterThanOrEqual(13);
  });

  it("no celular o maior título é title-lg (28px)", () => {
    expect(px("title-lg")).toBe(28);
  });

  it("cronômetros usam algarismos de largura fixa", () => {
    for (const name of ["text-timer-xl", "text-timer"]) {
      const start = css.indexOf(`@utility ${name} {`);
      expect(css.slice(start, css.indexOf("}", start)), name).toContain("tabular-nums");
    }
  });

  it("campos de formulário têm 16px (o iOS dá zoom abaixo disso)", () => {
    expect(css).toMatch(/input,\s*select,\s*textarea\s*{\s*font-size:\s*1rem;/);
  });
});
