import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { markItem, saveNote, undoImport } from "@/app/planos/actions";
import { PlanProgress } from "@/components/plans/plan-progress";
import { StudyPlan } from "@/components/plans/study-plan";
import { blockCount, progressOf, type Block, type Status } from "@/lib/plans/outline";

// UC45 e UC11 (#139, #140, #161): o que as ações pedem ao banco e o que a tela do plano mostra. Banco de mentira.

const db = vi.hoisted(() => ({ rows: [] as unknown[], filters: [] as string[][], rpc: vi.fn(), refresh: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: db.refresh }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }) }));
vi.mock("@/lib/subjects/load", () => ({
  requireSession: async () => ({
    userId: "eu",
    supabase: {
      rpc: db.rpc,
      from: (table: string) => {
        const call = [table];
        db.filters.push(call);
        const query = {
          update: (values: object) => (call.push(`set ${JSON.stringify(values)}`), query),
          select: () => query,
          eq: (column: string, value: string) => (call.push(`${column}=${value}`), query),
          maybeSingle: async () => db.rows.shift(),
        };
        return query;
      },
    },
  }),
}));

const ID = "0b0f6f0e-5a55-4a35-9d3e-0f6f5b1f2c11";
const AT = "2027-03-01T10:00:00.123456+00:00";
const mark = { kind: "subblock", id: ID, from: "pending", to: "done" } as const;

beforeEach(() => {
  db.rows = [];
  db.filters = [];
  db.rpc.mockReset();
  db.refresh.mockReset();
});

describe("UC45: marcar um item", () => {
  it("muda só o item da pessoa, a partir do estado que ela via", async () => {
    db.rows = [{ data: { updated_at: AT }, error: null }];
    expect(await markItem(mark)).toEqual({ status: "ok", changedAt: AT });
    expect(db.filters).toEqual([["study_subblocks", 'set {"status":"done"}', `id=${ID}`, "user_id=eu", "status=pending"]]);
    expect(db.refresh).toHaveBeenCalledOnce();
  });

  it("toque repetido ou resposta perdida: já está concluído, então deu certo", async () => {
    db.rows = [{ data: null, error: null }, { data: { status: "done", updated_at: AT }, error: null }];
    expect(await markItem(mark)).toEqual({ status: "ok", changedAt: AT });
  });

  it("mudou em outra tela: não sobrescreve", async () => {
    db.rows = [{ data: null, error: null }, { data: { status: "studying", updated_at: AT }, error: null }];
    expect(await markItem(mark)).toEqual({ status: "changed" });
  });

  it("desfazer confere o momento da mudança e é recusado se o item mudou depois", async () => {
    db.rows = [{ data: null, error: null }];
    expect(await markItem({ kind: "block", id: ID, from: "done", to: "studying", changedAt: AT })).toEqual({ status: "changed" });
    expect(db.filters).toEqual([["study_blocks", 'set {"status":"studying"}', `id=${ID}`, "user_id=eu", "status=done", `updated_at=${AT}`]]);
  });

  it("entrada ruim não chega ao banco, e erro do banco vira falha", async () => {
    for (const bad of [{ ...mark, id: "x" }, { ...mark, to: "ok" }, { ...mark, kind: "plan" }, { ...mark, changedAt: "ontem" }]) {
      expect(await markItem(bad as never)).toEqual({ status: "failed" });
    }
    expect(db.filters).toEqual([]);
    db.rows = [{ data: null, error: { message: "segredo" } }];
    expect(await markItem(mark)).toEqual({ status: "failed" });
  });
});

describe("UC11: salvar a anotação", () => {
  it("manda o item, o texto limpo e a versão; o dono é do banco", async () => {
    db.rpc.mockResolvedValue({ data: { status: "ok", version: ID }, error: null });
    expect(await saveNote({ kind: "subblock", id: ID, body: "a\r\nb\u0000\u202e", version: null })).toEqual({ status: "ok", version: ID });
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("save_study_note", { p_block_id: null, p_subblock_id: ID, p_body: "a\nb", p_version: null });
  });

  it("devolve o conflito com a outra versão, e nulo quando a outra tela apagou", async () => {
    const input = { kind: "block", id: ID, body: "a", version: ID } as const;
    db.rpc.mockResolvedValueOnce({ data: { status: "conflict", body: "b", version: ID }, error: null });
    expect(await saveNote(input)).toEqual({ status: "conflict", note: { body: "b", version: ID } });
    db.rpc.mockResolvedValueOnce({ data: { status: "conflict", body: "", version: null }, error: null });
    expect(await saveNote(input)).toEqual({ status: "conflict", note: null });
    db.rpc.mockResolvedValueOnce({ data: { status: "unavailable" }, error: null });
    expect(await saveNote(input)).toEqual({ status: "unavailable" });
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    expect(await saveNote(input)).toEqual({ status: "failed" });
  });

  it("texto grande demais não chega ao banco", async () => {
    expect(await saveNote({ kind: "block", id: ID, body: "a".repeat(10_001), version: null })).toEqual({ status: "failed" });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("com anotação, o desfazer da importação explica o motivo", async () => {
    db.rpc.mockResolvedValue({ data: "has_notes", error: null });
    expect((await undoImport(ID, ID)).detail).toContain("anotações");
  });
});

const items = (...status: Status[]) => status.map((s, i) => ({ id: `${s}-${i}`, title: `Item ${i}`, status: s }));
const PLAN: Block[] = [
  { id: "b1", title: "Pronto", subblocks: items("done", "done") },
  { id: "b2", title: "Atual", subblocks: [...items("done", "studying"), { id: "op", title: "Extra", optional: true, status: "done" }] },
  { id: "b3", title: "Sozinho", status: "pending" },
  { id: "b4", title: "Apoio", counts_progress: false, status: "done" },
];

describe("UC11: progresso e página do plano", () => {
  it("conta como o banco: sem opcionais e sem blocos de apoio", () => {
    expect(progressOf(PLAN)).toMatchObject({ done: 3, total: 5, summary: "1 bloco concluído, 1 em estudo e 1 pela frente." });
    expect(blockCount(PLAN[1])).toBe("1 de 2 itens, 1 opcional");
    expect(progressOf([PLAN[3]])).toBeNull();
    expect(progressOf([{ title: "a" }])?.summary).toBe("1 bloco pela frente.");
  });

  it("um traço por item, sem estilo inline", () => {
    const out = renderToStaticMarkup(h(PlanProgress, { progress: progressOf(PLAN)!, color: null }));
    expect(out.match(/<rect/g)).toHaveLength(5);
    expect(out).not.toContain("style=");
  });

  const draw = (props: object = {}) => renderToStaticMarkup(h(StudyPlan, { blocks: PLAN, color: null, aside: null, ...props } as never));

  it("só o bloco em estudo começa aberto, e o bloco sem itens também se marca", () => {
    const out = draw();
    expect(out.match(/<details[^>]*>/g)).toEqual(['<details class="group">', '<details class="group" open="">']);
    expect(out.match(/type="checkbox"/g)).toHaveLength(7);
    expect(out).toContain('aria-label="Concluído: Sozinho"');
    expect(out).not.toContain("<textarea");
  });

  it("o item vindo da lista de anotações chega aberto, com o texto dele", () => {
    const blocks: Block[] = [{ id: "b", title: "B", subblocks: [{ id: ID, title: "a", details: "<b>$x^2$</b>", note: { body: "minha nota", version: ID } }] }];
    const out = draw({ blocks: [...blocks, PLAN[0]], openItem: ID });
    expect(out).toContain("<details class=\"group\" open=\"\">");
    expect(out).toContain("minha nota</textarea>");
    expect(out).toContain("&lt;b&gt;<math><mrow><msup>");
    expect(out).toContain('aria-expanded="true"');
  });
});
