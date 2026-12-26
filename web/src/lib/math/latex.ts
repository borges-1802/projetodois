import { ACCENTS, BIG, DELIMITERS, FUNCTIONS, LETTERS, LIMITS, OPERATORS, SPACES, STYLES, styled } from "./symbols";

// Um pedaço de LaTeX para MathML, que o navegador desenha sozinho. Só o que aparece em planos de estudo: o resto
// devolve nulo, e a tela mostra a fórmula como texto. A saída é uma árvore de dados: quem monta o elemento é o React,
// então nenhum texto do plano vira HTML.

export type MathNode = { tag: string; attrs?: Record<string, string>; text?: string; children?: MathNode[] };

class Unsupported extends Error {}

const MAX_DEPTH = 40;
const FENCES: Record<string, [string, string]> = {
  matrix: ["", ""],
  smallmatrix: ["", ""],
  pmatrix: ["(", ")"],
  bmatrix: ["[", "]"],
  Bmatrix: ["{", "}"],
  vmatrix: ["|", "|"],
  Vmatrix: ["‖", "‖"],
  cases: ["{", ""],
  aligned: ["", ""],
  align: ["", ""],
  "align*": ["", ""],
  array: ["", ""],
};

const leaf = (tag: string, text: string, attrs?: Record<string, string>): MathNode => ({ tag, text, attrs });
const group = (children: MathNode[]): MathNode => (children.length === 1 ? children[0] : { tag: "mrow", children });
const fence = (text: string) => leaf("mo", text, { stretchy: "true" });
const upright = (text: string) => leaf("mi", text, { mathvariant: "normal" });

export function parseLatex(source: string, display = false): MathNode[] | null {
  try {
    const parser = new Parser(source, display);
    const nodes = parser.row(() => false);
    return nodes.length > 0 ? nodes : null;
  } catch (error) {
    if (error instanceof Unsupported) return null;
    throw error;
  }
}

class Parser {
  private readonly tokens: string[];
  private at = 0;
  private depth = 0;

  constructor(
    source: string,
    private readonly display: boolean,
  ) {
    this.tokens = source.match(/\\(?:[a-zA-Z]+|[^])|\s+|[^\\]/gu) ?? [];
    if (this.tokens.join("") !== source) throw new Unsupported();
  }

  private peek() {
    return this.tokens[this.at] as string | undefined;
  }

  private skipSpace() {
    while (this.peek()?.trim() === "") this.at++;
  }

  private next() {
    this.skipSpace();
    const token = this.tokens[this.at++];
    if (token === undefined) throw new Unsupported();
    return token;
  }

  private expect(token: string) {
    if (this.next() !== token) throw new Unsupported();
  }

  // Tudo até o fim, que quem chama reconhece e consome.
  row(ends: (token: string) => boolean): MathNode[] {
    if (++this.depth > MAX_DEPTH) throw new Unsupported();
    const nodes: MathNode[] = [];
    for (this.skipSpace(); this.peek() !== undefined && !ends(this.peek()!); this.skipSpace()) nodes.push(this.scripted());
    this.depth--;
    return nodes;
  }

  private braced(): MathNode[] {
    this.expect("{");
    const nodes = this.row((token) => token === "}");
    this.expect("}");
    return nodes;
  }

  // O texto entre chaves, como foi escrito: \text{se } e o nome de um ambiente.
  private raw(): string {
    this.expect("{");
    let text = "";
    for (let token = this.tokens[this.at++]; token !== "}"; token = this.tokens[this.at++]) {
      if (token === undefined || token === "{") throw new Unsupported();
      text += token.length === 2 && token[0] === "\\" ? token[1] : token;
    }
    return text;
  }

  // Um argumento: {grupo} ou um símbolo só, como em x^2.
  private argument(): MathNode {
    this.skipSpace();
    return this.peek() === "{" ? group(this.braced()) : this.atom().node;
  }

  private scripted(): MathNode {
    const { node: base, limits } = this.atom();
    let sub: MathNode | undefined;
    let sup: MathNode | undefined;
    for (this.skipSpace(); ; this.skipSpace()) {
      const token = this.peek();
      if (token === "_" && !sub) {
        this.at++;
        sub = this.argument();
      } else if (token === "^" && !sup) {
        this.at++;
        sup = this.argument();
      } else if (token === "'" && !sup) {
        let primes = "";
        for (; this.peek() === "'"; this.at++) primes += "′";
        sup = leaf("mo", primes);
      } else if (token === "_" || token === "^" || token === "'") {
        throw new Unsupported();
      } else break;
    }
    if (!sub && !sup) return base;
    const [both, below, above] = limits ? ["munderover", "munder", "mover"] : ["msubsup", "msub", "msup"];
    if (sub && sup) return { tag: both, children: [base, sub, sup] };
    return sub ? { tag: below, children: [base, sub] } : { tag: above, children: [base, sup!] };
  }

  private atom(): { node: MathNode; limits?: boolean } {
    const token = this.next();
    if (token[0] === "\\") return this.command(token.slice(1));
    if (token === "{") {
      this.at--;
      return { node: group(this.braced()) };
    }
    if (/^[\^_}&$#%]$/.test(token)) throw new Unsupported();
    if (/^\d$/.test(token)) {
      let number = token;
      // vírgula ou ponto só entre algarismos: "1,5" é um número, "f(1, 2)" não
      while (/^\d$/.test(this.peek() ?? "") || (/^[.,]$/.test(this.peek() ?? "") && /^\d$/.test(this.tokens[this.at + 1] ?? ""))) {
        number += this.tokens[this.at++];
      }
      return { node: leaf("mn", number) };
    }
    if (/^\p{L}$/u.test(token)) return { node: leaf("mi", token) };
    if (token === "-") return { node: leaf("mo", "−") };
    if (token === "~") return { node: { tag: "mspace", attrs: { width: "0.25em" } } };
    return { node: leaf("mo", token, /^[()[\]|/]$/.test(token) ? { stretchy: "false" } : undefined) };
  }

  private command(name: string): { node: MathNode; limits?: boolean } {
    if (LETTERS[name]) return { node: name[0] === name[0].toUpperCase() ? upright(LETTERS[name]) : leaf("mi", LETTERS[name]) };
    if (OPERATORS[name]) return { node: leaf("mo", OPERATORS[name]) };
    if (BIG[name]) return { node: leaf("mo", BIG[name]), limits: true };
    if (LIMITS.has(name)) return { node: leaf("mi", name), limits: this.display };
    if (FUNCTIONS.has(name)) return { node: leaf("mi", name) };
    if (DELIMITERS[name]) return { node: leaf("mo", DELIMITERS[name], { stretchy: "false" }) };
    if (SPACES[name] !== undefined) return { node: { tag: "mspace", attrs: { width: SPACES[name] } } };
    if (/^[%&#$_]$/.test(name)) return { node: leaf("mtext", name) };
    if (ACCENTS[name]) {
      return { node: { tag: "mover", attrs: { accent: "true" }, children: [this.argument(), leaf("mo", ACCENTS[name], { stretchy: String(/^(wide|over)/.test(name)) })] } };
    }
    if (STYLES.has(name)) return { node: restyle(this.argument(), name) };

    switch (name) {
      case "frac":
      case "dfrac":
      case "tfrac":
        return { node: { tag: "mfrac", children: [this.argument(), this.argument()] } };
      case "binom":
        return {
          node: {
            tag: "mrow",
            children: [fence("("), { tag: "mfrac", attrs: { linethickness: "0" }, children: [this.argument(), this.argument()] }, fence(")")],
          },
        };
      case "sqrt": {
        this.skipSpace();
        if (this.peek() !== "[") return { node: { tag: "msqrt", children: [this.argument()] } };
        this.at++;
        const index = group(this.row((token) => token === "]"));
        this.expect("]");
        return { node: { tag: "mroot", children: [this.argument(), index] } };
      }
      case "underline":
        return { node: { tag: "munder", children: [this.argument(), leaf("mo", "_", { stretchy: "true" })] } };
      case "text":
      case "textbf":
      case "textit":
      case "mbox":
        // o MathML junta os espaços das pontas
        return { node: leaf("mtext", this.raw().replace(/^\s+|\s+$/g, "\u00a0")) };
      case "mathrm":
      case "operatorname":
        return { node: leaf("mi", this.raw(), { mathvariant: "normal" }) };
      case "left": {
        const open = this.delimiter();
        const inner = this.row((token) => token === "\\right");
        this.expect("\\right");
        return { node: { tag: "mrow", children: [open, ...inner, this.delimiter()].filter((node) => node !== null) } };
      }
      case "begin":
        return { node: this.environment() };
      case "displaystyle":
      case "limits":
      case "nolimits":
        return { node: { tag: "mrow", children: [] } };
    }
    throw new Unsupported();
  }

  private delimiter(): MathNode | null {
    const token = this.next();
    if (token === ".") return null;
    const text = token[0] === "\\" ? DELIMITERS[token.slice(1)] : /^[()[\]|/]$/.test(token) ? token : undefined;
    if (!text) throw new Unsupported();
    return fence(text);
  }

  private environment(): MathNode {
    const name = this.raw();
    if (!FENCES[name]) throw new Unsupported();
    if (name === "array") this.raw();
    const rows: MathNode[] = [];
    for (;;) {
      const cells: MathNode[] = [];
      for (;;) {
        cells.push({ tag: "mtd", children: this.row((token) => token === "&" || token === "\\\\" || token === "\\end") });
        if (this.peek() !== "&") break;
        this.at++;
      }
      const empty = cells.length === 1 && cells[0].children?.length === 0;
      if (!empty) rows.push({ tag: "mtr", children: cells });
      if (this.next() === "\\end") break;
    }
    if (this.raw() !== name || rows.length === 0) throw new Unsupported();
    const [open, close] = FENCES[name];
    const table: MathNode = { tag: "mtable", attrs: name === "cases" ? { columnalign: "left" } : undefined, children: rows };
    return { tag: "mrow", children: [...(open ? [fence(open)] : []), table, ...(close ? [fence(close)] : [])] };
  }
}

function restyle(node: MathNode, style: string): MathNode {
  if (node.text !== undefined) return { ...node, text: Array.from(node.text, (char) => styled(char, style)).join("") };
  return { ...node, children: node.children?.map((child) => restyle(child, style)) };
}

// ---------------------------------------------------------------------------

export type TextPart = { text: string } | { math: MathNode[]; display: boolean };

// Separa o texto das fórmulas ($...$ na linha, $$...$$ em destaque). Um $ solto continua texto: a fórmula começa colada
// no $ e termina colada nele, na mesma linha e sem algarismo depois, como em "custa $5 e $6".
export function splitMath(source: string): TextPart[] {
  const parts: TextPart[] = [];
  let text = "";
  let at = 0;

  const push = (math: MathNode[], display: boolean, end: number) => {
    // a fórmula em destaque já ocupa a própria linha
    if (display) text = text.replace(/\n$/, "");
    if (text) parts.push({ text });
    text = "";
    parts.push({ math, display });
    at = display && source[end] === "\n" ? end + 1 : end;
  };

  while (at < source.length) {
    if (source.startsWith("\\$", at)) {
      text += "$";
      at += 2;
      continue;
    }
    if (source[at] === "$") {
      const display = source[at + 1] === "$";
      const start = at + (display ? 2 : 1);
      const end = closing(source, start, display);
      const math = end === -1 ? null : parseLatex(source.slice(start, end), display);
      if (math) {
        push(math, display, end + (display ? 2 : 1));
        continue;
      }
      // inválida: aparece inteira como foi escrita
      const stop = end === -1 ? start : end + (display ? 2 : 1);
      text += source.slice(at, stop);
      at = stop;
      continue;
    }
    text += source[at++];
  }
  if (text) parts.push({ text });
  return parts;
}

function closing(source: string, start: number, display: boolean): number {
  if (!display && /^\s?$/.test(source[start] ?? "")) return -1;
  for (let at = start; at < source.length; at++) {
    const char = source[at];
    if (char === "\\") at++;
    else if (display) {
      if (source.startsWith("$$", at)) return at;
    } else if (char === "\n") return -1;
    else if (char === "$") return at > start && !/\s/.test(source[at - 1]) && !/\d/.test(source[at + 1] ?? "") ? at : -1;
  }
  return -1;
}

export const hasMath = (source: string) => source.includes("$") && splitMath(source).some((part) => "math" in part);
