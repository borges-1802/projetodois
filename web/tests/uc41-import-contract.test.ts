import { describe, expect, it } from "vitest";
import { parsePlan, toDatabase, type PlanProblem } from "@/lib/plans/contract";
import { AI_INSTRUCTIONS, EXAMPLE_PLAN } from "@/lib/plans/instructions";
import { blockStatus, plannedTime, progressText, sizeOf } from "@/lib/plans/outline";

// UC41 (#133, #136): o formato do plano. Só planos fictícios.

const ID = "0b0f6f0e-5a55-4a35-9d3e-0f6f5b1f2c11";
const base = (over: object = {}) => ({ schema_version: 1, title: "Física", blocks: [{ title: "Cinemática", subblocks: [{ title: "Velocidade" }] }], ...over });
const withItem = (item: object) => base({ blocks: [{ title: "Cinemática", subblocks: [{ title: "Velocidade" }, item] }] });

function plan(raw: unknown) {
  const result = parsePlan(typeof raw === "string" ? raw : JSON.stringify(raw));
  if (!result.ok) throw new Error(JSON.stringify(result.problem));
  return result.plan;
}
function problem(raw: unknown): PlanProblem {
  const result = parsePlan(typeof raw === "string" ? raw : JSON.stringify(raw));
  if (result.ok) throw new Error("era para recusar");
  return result.problem;
}

describe("UC41: plano aceito", () => {
  it("lê o plano com texto e crases em volta, apara espaços e trata nulo e vazio como ausentes", () => {
    const read = plan(`Aqui está:\n\`\`\`json\n${JSON.stringify(base({ title: "  Física  ", notes: "", blocks: [{ title: "A", code: null, notes: "um\r\ndois" }] }))}\n\`\`\``);
    expect(read.title).toBe("Física");
    expect(read.notes).toBeUndefined();
    expect(read.blocks[0].code).toBeUndefined();
    expect(read.blocks[0].notes).toBe("um\ndois");
  });

  it("fórmulas entram e saem iguais, inclusive em várias linhas entre $$", () => {
    const details = "Com $\\theta$ e $v \\neq 0$:\n$$\nA = \\begin{bmatrix} 1 \\\\ 2 \\end{bmatrix}\n$$";
    expect(plan(withItem({ title: "x", details })).blocks[0].subblocks?.[1].details).toBe(details);
  });

  // o que um editor de Markdown faz com o texto ao copiar
  const asMarkdown = (json: string) =>
    json
      .replace(/\\(?=[!-/:-@[-\x60{-~])/g, "\\\\")
      .replace(/^ +/gm, (spaces) => "&#x20;" + spaces.slice(1))
      .replace(/\n/g, "\\\n");

  it("copiado como Markdown, vira o mesmo plano: barras no fim da linha, &#x20; e barras a mais", () => {
    const details = 'Diga "por quê".\nCom $\\theta$, $U \\cap W$ e $\\{x_1\\}$:\n$$\n\\begin{bmatrix} 1 \\\\ 2 \\end{bmatrix}\n$$';
    const json = JSON.stringify(base({ notes: "um\ndois", blocks: [{ title: "Matrizes $[A \\mid I]$", subblocks: [{ title: "x", details }] }] }), null, 2);
    const copied = asMarkdown(json);
    expect(copied).toContain("{\\\n&#x20;");
    expect(copied).toContain("\\\\\\theta");
    expect(plan(copied)).toEqual(plan(json));
    expect(plan(copied.replace(/\n/g, "\r\n"))).toEqual(plan(json));
    expect(plan(json.replace(/^ +/gm, (spaces) => "\u00a0".repeat(spaces.length)))).toEqual(plan(json));
  });

  it("um JSON certo não é mexido, mesmo com essas marcas no texto", () => {
    const notes = "Escreva &#x20; e \\[ no caderno";
    expect(plan(base({ notes })).notes).toBe(notes);
  });

  it("copiado como Markdown e com erro de verdade, o aviso mostra a linha certa e limpa", () => {
    const wrong = '{\n  "schema_version": 1,\n  "title": "Física"\n  "blocks": []\n}';
    expect(problem(asMarkdown(wrong))).toEqual(problem(wrong));
    expect(problem(asMarkdown(wrong)).place).toBe("Linha 4");
  });

  it("cifrão de dinheiro não vira fórmula", () => {
    expect(plan(base({ notes: "Livro R$ 50\nApostila R$ 20" })).notes).toContain("\n");
  });

  it("aceita o tamanho máximo e recusa um item a mais", () => {
    const blocks = (n: number, items: number) => Array.from({ length: n }, () => ({ title: "b", subblocks: Array.from({ length: items }, () => ({ title: "i" })) }));
    expect(plan(base({ blocks: blocks(50, 10) })).blocks).toHaveLength(50);
    expect(problem(base({ blocks: blocks(51, 1) })).title).toBe("São 51 blocos, e o limite é 50");
    expect(problem(base({ blocks: blocks(3, 167) })).title).toBe("São 501 itens, e o limite é 500");
  });

  it("id é aceito, mas não vai para o banco num plano novo", () => {
    const read = plan(base({ blocks: [{ id: ID, title: "A" }] }));
    expect(read.blocks[0].id).toBe(ID);
    expect(JSON.parse(toDatabase(read))).toEqual({ title: "Física", blocks: [{ title: "A" }] });
  });
});

describe("UC41: plano recusado, com o lugar do erro", () => {
  it.each<[string, unknown, Partial<PlanProblem>]>([
    ["vazio", "  ", { title: "Falta o plano" }],
    ["sem objeto", "não sei", { title: "Não há um plano neste texto" }],
    ["cortado", '{"schema_version": 1, "title": "A", "blocks": [{"title": "B"}', { title: "O texto está incompleto" }],
    ["vírgula faltando", '```\n{\n"schema_version": 1\n"title": "A"\n}', { title: "O JSON tem um erro de escrita", place: "Linha 4" }],
    ["grande", base({ notes: "a".repeat(256 * 1024) }), { title: "O plano passa de 256 KB" }],
    ["sem versão", { title: "A", blocks: [] }, { title: "Falta a versão do formato" }],
    ["sem título", base({ title: " " }), { title: "Falta o título", place: undefined }],
    ["sem blocos", base({ blocks: [] }), { title: "O plano não tem blocos" }],
    ["user_id", base({ user_id: ID }), { title: "Este campo não é aceito", sample: '"user_id"' }],
    ["campo estranho no item", withItem({ title: "x", nivel: 3 }), { sample: '"nivel"', place: "Bloco 1, Cinemática, item 2" }],
    ["item sem título", withItem({ title: "" }), { title: "Falta o título", place: "Bloco 1, Cinemática, item 2", sample: '"title": ""' }],
    ["item que não é objeto", base({ blocks: [{ title: "A", subblocks: ["x"] }] }), { place: "Bloco 1, A, item 1" }],
    ["prioridade", withItem({ title: "x", priority: "alta" }), { title: "Este valor não é aceito", sample: '"priority": "alta"' }],
    ["tempo com aspas", withItem({ title: "x", estimated_minutes: "10" }), { sample: '"estimated_minutes": "10"' }],
    ["tempo zero", withItem({ title: "x", estimated_minutes: 0 }), { title: "Este valor não é aceito" }],
    ["título longo", withItem({ title: "a".repeat(201) }), { title: "Texto longo demais", fix: "Use até 200 caracteres." }],
    ["detalhe longo", withItem({ title: "x", details: "a".repeat(2001) }), { fix: "Use até 2.000 caracteres." }],
    ["caractere de controle", withItem({ title: "x", details: "a\u0007b" }), { title: "Há um caractere que não aparece na tela" }],
    ["nulo no texto", withItem({ title: "x", details: "a\u0000b" }), { title: "Há um caractere que não aparece na tela" }],
    ["metade de emoji", String.raw`{"schema_version":1,"title":"A\ud83d","blocks":[{"title":"B"}]}`, { title: "Há um caractere que não aparece na tela" }],
    ["título invisível", base({ title: "\u200b" }), { title: "Há um caractere que não aparece na tela" }],
    ["id repetido", base({ blocks: [{ id: ID, title: "A", subblocks: [{ id: ID.toUpperCase(), title: "x" }] }] }), { title: "Este id aparece duas vezes", place: "Bloco 1, A, item 1" }],
  ])("%s", (_name, raw, expected) => {
    expect(problem(raw)).toMatchObject(expected);
  });

  // texto como a IA escreve quando esquece de dobrar a barra
  it.each(["\\theta", "\\times", "\\nu", "\\neq", "\\beta", "\\frac{1}{2}", "\\rho", "\\perp", "\\underline{x}", "\\Delta"])("fórmula sem escape: %s", (command) => {
    const raw = `{"schema_version": 1, "title": "A", "blocks": [{"title": "B", "subblocks": [{"title": "c", "details": "Usar $x ${command}$."}]}]}`;
    expect(problem(raw)).toEqual({
      title: "A fórmula precisa de duas barras",
      place: "Bloco 1, B, item 1",
      sample: `$x ${command}$`,
      fix: `Escreva $x \\${command}$`,
    });
  });

  it("numa fórmula de várias linhas, tabulação também é recusada", () => {
    expect(problem(withItem({ title: "x", details: "$$\nx \theta\n$$" })).title).toBe("A fórmula precisa de duas barras");
  });
});

describe("UC41: instruções e resumo do plano", () => {
  it("o exemplo das instruções passa no contrato e está no texto copiado", () => {
    const read = plan(EXAMPLE_PLAN);
    expect(AI_INSTRUCTIONS).toContain(EXAMPLE_PLAN);
    expect(sizeOf(read.blocks)).toBe("2 blocos e 4 itens");
    expect(plannedTime(read.blocks)).toBe("Previsto: 2 h (1 item sem tempo)");
    expect(progressText(read.blocks)).toBe("1 item concluído e 1 em estudo");
    expect(read.blocks.map(blockStatus)).toEqual(["studying", "pending"]);
  });

  it("opcional não segura o bloco; só de opcionais, conta", () => {
    const done = { title: "a", status: "done" as const };
    expect(blockStatus({ title: "b", subblocks: [done, { title: "c", optional: true }] })).toBe("done");
    expect(blockStatus({ title: "b", subblocks: [{ ...done, optional: true }, { title: "c", optional: true }] })).toBe("studying");
  });

  it("o tempo do bloco vale quando nenhum item tem tempo", () => {
    expect(plannedTime([{ title: "b", estimated_minutes: 90, subblocks: [{ title: "a" }] }])).toBe("Previsto: 1 h 30");
    expect(plannedTime([{ title: "b" }])).toBe("Sem tempo previsto");
  });
});
