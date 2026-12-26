import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichText } from "@/components/ui/rich-text";
import { hasMath } from "@/lib/math/latex";

// UC11 (#141): fórmulas em LaTeX desenhadas com MathML, sem HTML vindo do texto.

const html = (text: string) => renderToStaticMarkup(h(RichText, { text }));
const plain = (text: string) => html(text).replace(/^<div[^>]*>|<\/div>$/g, "");

describe("UC11: fórmulas", () => {
  it("fração, somatório com limites e letra grega", () => {
    const out = html("$$\\sum_{i=1}^{n} \\frac{\\theta}{2}$$");
    expect(out).toContain('display="block"');
    expect(out).toContain("<munderover><mo>∑</mo>");
    expect(out).toContain("<mfrac><mi>θ</mi><mn>2</mn></mfrac>");
  });

  it.each([
    "\\dim N(A) + \\dim \\operatorname{Im}(A) = \\dim(\\text{domínio})",
    "N(A^T) = \\operatorname{Im}(A)^\\perp",
    "H = I - 2\\hat{n}\\hat{n}^T",
    "[A \\mid I]",
    "U \\cap W",
    "x \\in \\mathbb{R}^n",
    "\\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}",
    "\\left\\{ x_1, \\dots, x_n \\right\\}",
    "\\sqrt[3]{x} \\neq \\lim_{h \\to 0} f'(h)",
    "\\overline{AB} \\cdot \\vec{v}",
    "\\begin{cases} 1, & x > 0 \\\\ 0 & \\text{se não} \\end{cases}",
  ])("desenha %s", (formula) => {
    const out = html(`$${formula}$`);
    expect(out).toContain("<math>");
    expect(out).not.toMatch(/\\|\$|style=/);
  });

  it("conjuntos numéricos e número com vírgula", () => {
    expect(html("$\\mathbb{R}$")).toContain("<mi>ℝ</mi>");
    expect(html("$1,5$")).toContain("<mn>1,5</mn>");
  });

  it.each(["\\naoexiste{x}", "\\frac{1}", "x^", "{x", "x}", "a^b^c", "\\left( x", "\\begin{pmatrix} 1", "x & y", "{".repeat(60) + "}".repeat(60)])(
    "fórmula inválida aparece como foi escrita: %s",
    (formula) => expect(plain(`antes $${formula}$ depois`)).toBe(`antes $${formula}$ depois`.replaceAll("&", "&amp;")),
  );

  it.each(["custa R$ 10 e R$ 20", "de US$10 a US$20", "só $5", "paga $5 e $6 de troco", "$ x $", "a $x\ny$ b", "$$", "$$$$"])("cifrão solto continua texto: %s", (text) => {
    expect(plain(text)).toBe(text);
    expect(hasMath(text)).toBe(false);
  });

  it("cifrão escapado vira cifrão, e o preço não engole a fórmula seguinte", () => {
    expect(plain("\\$5")).toBe("$5");
    expect(plain("de US$10 a US$20 com $x$")).toMatch(/^de US\$10 a US\$20 com <math>/);
  });

  it("marcação no texto ou na fórmula é escapada", () => {
    for (const text of ["<img src=x onerror=alert(1)>", "$\\text{<img src=x>}$", "$<img>$"]) expect(html(text)).not.toContain("<img");
  });
});
