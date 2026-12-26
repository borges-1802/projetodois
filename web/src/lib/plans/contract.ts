import { z } from "zod";
import { isPlainName } from "@/lib/subjects/schema";

// UC41 (#133): o formato do plano em JSON, versão 1. Objetos estritos: campo desconhecido é recusado, inclusive user_id.
// Os limites são os mesmos do banco, que confere tudo de novo.

export const MAX_BYTES = 256 * 1024;
export const MAX_BLOCKS = 50;
export const MAX_ITEMS = 500;

export type PlanProblem = { title: string; place?: string; sample?: string; fix?: string };

// --- Fórmulas -------------------------------------------------------------------------------------------------------
// Uma barra só (\theta) vira tabulação, quebra de linha ou erro ao ler o JSON. Dentro de $...$ nada disso é de
// propósito; dentro de $$...$$ a quebra de linha é aceita. Cifrão depois de letra (R$) é dinheiro.
const FORMULA = /\$\$[\s\S]*?\$\$|(?<![\p{L}\\$])\$[^$]+\$/gu;
const ESCAPES: Record<string, string> = { "\t": "\\t", "\n": "\\n", "\r": "\\r", "\b": "\\b", "\f": "\\f" };
// marca, no texto, a barra que o JSON não aceita (caractere de uso privado do Unicode)
const BAD_SLASH = "\uE000";

const asTyped = (formula: string, slash: string) =>
  formula.replace(/[\\\uE000\t\n\r\b\f]/g, (c) => (c === "\\" ? "\\\\" : c === BAD_SLASH ? slash : slash + ESCAPES[c].slice(1)));

function brokenFormula(value: string): string | null {
  for (const [formula] of value.matchAll(FORMULA)) {
    if (formula.includes(BAD_SLASH) || (formula.startsWith("$$") ? /[\t\r\b\f]/ : /[\t\n\r\b\f]/).test(formula)) return formula;
  }
  return null;
}

const short = (text: string) => (text.length > 80 ? `${text.slice(0, 79)}…` : text);

const formulaProblem = (formula: string): Omit<PlanProblem, "place"> => ({
  title: "A fórmula precisa de duas barras",
  sample: short(asTyped(formula, "\\")),
  fix: `Escreva ${short(asTyped(formula, "\\\\"))}`,
});

// --- Contrato -------------------------------------------------------------------------------------------------------

const FORBIDDEN_IN_TEXT = /[\0-\x08\x0B-\x1F\x7F-\x9F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
const LONE_SURROGATE = /\p{Cs}/u;

type Rule = "missing" | "formula" | "long" | "characters";

const text = (max: number, lines: "one" | "many") =>
  z.string().transform((raw, ctx) => {
    const value = raw.replace(/\r\n/g, "\n");
    const plain = lines === "one" ? value.trim() === "" || isPlainName(value.trim()) : !FORBIDDEN_IN_TEXT.test(value);
    const rule: Rule | null = brokenFormula(value)
      ? "formula"
      : !plain || LONE_SURROGATE.test(value)
        ? "characters"
        : value.trim().length > max
          ? "long"
          : null;
    if (rule) {
      ctx.addIssue({ code: "custom", message: rule, params: { max } });
      return z.NEVER;
    }
    return value.trim();
  });

const required = (max: number) => text(max, "one").refine((value) => value !== "", "missing" satisfies Rule);
// nulo e texto vazio valem como campo ausente
const optional = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => (value === "" ? undefined : (value ?? undefined)));

const common = {
  id: optional(z.uuid()),
  code: optional(text(20, "one")),
  title: required(200),
  priority: optional(z.enum(["max", "high", "normal"])),
  estimated_minutes: optional(z.int().min(1).max(10_000)),
  status: optional(z.enum(["pending", "studying", "done"])),
};

const itemSchema = z.strictObject({ ...common, details: optional(text(2000, "many")), optional: optional(z.boolean()) });

const blockSchema = z.strictObject({
  ...common,
  section: optional(text(60, "one")),
  materials: optional(text(2000, "many")),
  notes: optional(text(2000, "many")),
  counts_progress: optional(z.boolean()),
  subblocks: optional(z.array(itemSchema)),
});

const planSchema = z.strictObject({
  schema_version: z.literal(1),
  title: required(200),
  notes: optional(text(20_000, "many")),
  blocks: z.array(blockSchema).min(1),
});

export type Plan = z.output<typeof planSchema>;

// --- Erros em português, com o lugar ----------------------------------------------------------------------------------

const REQUIRED = "Falta ";
const LABEL: Record<string, string> = { title: "o título", schema_version: "a versão do formato", blocks: "a lista de blocos" };
const EXPECTED: Record<string, string> = {
  id: "Só use o id que veio do app. Num plano novo, apague esta linha.",
  priority: 'Use "max", "high" ou "normal".',
  status: 'Use "pending", "studying" ou "done".',
  estimated_minutes: "Use minutos inteiros, de 1 a 10000, sem aspas.",
  counts_progress: "Use true ou false, sem aspas.",
  optional: "Use true ou false, sem aspas.",
  blocks: "Use uma lista entre colchetes [ ].",
  subblocks: "Use uma lista entre colchetes [ ].",
  schema_version: 'Escreva no começo: "schema_version": 1.',
};

function valueAt(root: unknown, path: PropertyKey[]): unknown {
  return path.reduce<unknown>((value, key) => (value && typeof value === "object" ? (value as Record<PropertyKey, unknown>)[key] : undefined), root);
}

const field = (key: string, value: unknown) => short(value === undefined ? `"${key}"` : `"${key}": ${JSON.stringify(value)}`);

// ["blocks", 1, "subblocks", 2, "title"] -> "Bloco 2, Matrizes, item 3"
function placeOf(root: unknown, path: PropertyKey[]): string | undefined {
  if (path[0] !== "blocks" || typeof path[1] !== "number") return undefined;
  const name = valueAt(root, ["blocks", path[1], "title"]);
  const inItem = path[2] === "subblocks" && typeof path[3] === "number";
  return [
    `Bloco ${path[1] + 1}`,
    typeof name === "string" && isPlainName(name) && (inItem || path[2] !== "title") && short(name.trim()),
    inItem && `item ${(path[3] as number) + 1}`,
  ]
    .filter(Boolean)
    .join(", ");
}

function problemOf(root: unknown, issue: z.core.$ZodIssue): PlanProblem {
  const place = placeOf(root, issue.path);
  if (issue.code === "unrecognized_keys") {
    return { title: "Este campo não é aceito", place, sample: field(issue.keys[0], undefined), fix: "Apague a linha dele." };
  }
  const key = [...issue.path].reverse().find((part): part is string => typeof part === "string") ?? "";
  const value = valueAt(root, issue.path);
  const sample = field(key, typeof value === "object" ? undefined : value);

  if (issue.message === "formula") return { ...formulaProblem(brokenFormula(String(value).replace(/\r\n/g, "\n")) ?? ""), place };
  if (issue.message === "long" && issue.code === "custom") {
    return { title: "Texto longo demais", place, sample, fix: `Use até ${Number(issue.params?.max).toLocaleString("pt-BR")} caracteres.` };
  }
  if (issue.message === "characters") {
    return { title: "Há um caractere que não aparece na tela", place, sample, fix: "Escreva de novo, só com texto simples." };
  }
  if (typeof issue.path.at(-1) === "number" || issue.path.length === 0) {
    return { title: "Era para ser um objeto { }", place, sample: short(JSON.stringify(value) ?? "") };
  }
  if (key === "blocks" && Array.isArray(value)) return { title: "O plano não tem blocos", fix: "Peça à IA pelo menos um." };
  const missing = value === undefined || value === null || (typeof value === "string" && value.trim() === "");
  if (missing && LABEL[key]) return { title: REQUIRED + LABEL[key], place, sample: key === "title" ? sample : undefined, fix: EXPECTED[key] };
  return { title: "Este valor não é aceito", place, sample, fix: EXPECTED[key] ?? "Use texto entre aspas." };
}

const tooMany = (what: string, count: number, max: number): PlanProblem => ({
  title: `São ${count} ${what}, e o limite é ${max}`,
  fix: "Divida em um plano por prova.",
});

// --- Leitura do texto ---------------------------------------------------------------------------------------------------

// Copiado de uma tela que escreve em Markdown (chat, documento), o JSON chega com barra no fim das linhas, "&#x20;" no
// lugar dos espaços e barra a mais antes de pontuação. Barra seguida de quebra de linha nunca é JSON válido, então
// reconhecer a cópia não confunde um plano escrito com erro. O espaço especial de páginas (\u00a0) sozinho só vira espaço.
const MARKDOWN_COPY = /\\\r?\n|&#x20;|&nbsp;/i;
const MARKDOWN_MARKS = /\\(\r?\n|[!-/:-@[-`{-~])|&#x20;|&nbsp;/gi;

function cleanCopy(json: string): string {
  const spaced = json.replaceAll("\u00a0", " ");
  return MARKDOWN_COPY.test(spaced) ? spaced.replace(MARKDOWN_MARKS, (_, escaped?: string) => escaped ?? " ") : spaced;
}

// Barra que não abre um escape do JSON (\perp, \underline). Os escapes certos são consumidos inteiros.
const SLASHES = /\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})|\\/g;

// O JSON nem abre por causa de uma barra solta: marca a barra, abre assim e acha em que texto ela está.
function looseSlash(json: string): PlanProblem | null {
  if (![...json.matchAll(SLASHES)].some(([found]) => found === "\\")) return null;
  let root: unknown;
  try {
    root = JSON.parse(json.replace(SLASHES, (found) => (found === "\\" ? BAD_SLASH : found)));
  } catch {
    return null;
  }
  const search = (value: unknown, path: PropertyKey[]): PlanProblem | null => {
    if (typeof value === "string") {
      if (!value.includes(BAD_SLASH)) return null;
      const formula = brokenFormula(value);
      const at = value.indexOf(BAD_SLASH);
      return { ...formulaProblem(formula ?? value.slice(Math.max(0, at - 20), at + 20)), ...(formula ? {} : { title: "A barra precisa ser dupla" }), place: placeOf(root, path) };
    }
    if (!value || typeof value !== "object") return null;
    for (const [key, child] of Object.entries(value)) {
      const found = search(child, [...path, Array.isArray(value) ? Number(key) : key]);
      if (found) return found;
    }
    return null;
  };
  return search(root, []);
}

function syntaxProblem(json: string, lineOffset: number, error: unknown): PlanProblem {
  const slash = looseSlash(json);
  if (slash) return slash;
  const at = Number(/position (\d+)/.exec(String(error))?.[1] ?? Number.NaN);
  if (Number.isNaN(at) || json.slice(at).trim() === "") {
    return { title: "O texto está incompleto", fix: "Copie da primeira até a última chave { }." };
  }
  const line = json.slice(0, at).split("\n").length;
  return {
    title: "O JSON tem um erro de escrita",
    place: `Linha ${line + lineOffset}`,
    sample: short(json.split("\n")[line - 1].trim()),
    fix: "Confira aspas e vírgulas perto daí.",
  };
}

export type ParsedPlan = { ok: true; plan: Plan } | { ok: false; problem: PlanProblem };

export function parsePlan(raw: string): ParsedPlan {
  const fail = (problem: PlanProblem): ParsedPlan => ({ ok: false, problem });
  if (raw.trim() === "") return fail({ title: "Falta o plano", fix: "Cole o texto ou escolha um arquivo." });
  if (Buffer.byteLength(raw) > MAX_BYTES) return fail({ title: "O plano passa de 256 KB", fix: "Divida em um plano por prova." });

  // a IA costuma devolver o JSON com texto ou crases em volta
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) return fail({ title: "Não há um plano neste texto", fix: "Copie da primeira até a última chave { }." });
  const copied = raw.slice(start, end + 1);
  const lineOffset = raw.slice(0, start).split("\n").length - 1;
  let root: unknown;
  try {
    root = JSON.parse(copied);
  } catch (error) {
    const json = cleanCopy(copied);
    if (json === copied) return fail(syntaxProblem(copied, lineOffset, error));
    try {
      root = JSON.parse(json);
    } catch (stillWrong) {
      return fail(syntaxProblem(json, lineOffset, stillWrong));
    }
  }

  // limites antes do resto: não vale conferir milhares de itens para depois recusar
  const blocks = valueAt(root, ["blocks"]);
  if (Array.isArray(blocks)) {
    if (blocks.length > MAX_BLOCKS) return fail(tooMany("blocos", blocks.length, MAX_BLOCKS));
    const items = blocks.reduce<number>((sum, block) => {
      const list = valueAt(block, ["subblocks"]);
      return sum + (Array.isArray(list) ? list.length : 0);
    }, 0);
    if (items > MAX_ITEMS) return fail(tooMany("itens", items, MAX_ITEMS));
  }

  const parsed = planSchema.safeParse(root);
  if (!parsed.success) return fail(problemOf(root, parsed.error.issues[0]));

  const seen = new Set<string>();
  for (const [b, block] of parsed.data.blocks.entries()) {
    const own: [string | undefined, PropertyKey[]][] = [
      [block.id, ["blocks", b, "id"]],
      ...(block.subblocks ?? []).map((item, i): [string | undefined, PropertyKey[]] => [item.id, ["blocks", b, "subblocks", i, "id"]]),
    ];
    for (const [id, path] of own) {
      if (!id) continue;
      if (seen.has(id.toLowerCase())) {
        return fail({ title: "Este id aparece duas vezes", place: placeOf(root, path), sample: field("id", id), fix: EXPECTED.id });
      }
      seen.add(id.toLowerCase());
    }
  }
  return { ok: true, plan: parsed.data };
}

// O que vai para o banco: sem a versão e sem os id, que num plano novo não querem dizer nada (#149).
export function toDatabase(plan: Plan): string {
  return JSON.stringify(plan, (key, value) => (key === "id" || key === "schema_version" ? undefined : value));
}
