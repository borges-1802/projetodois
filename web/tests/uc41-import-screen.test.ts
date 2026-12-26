import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkPlan, importPlan, undoImport } from "@/app/planos/actions";
import { ImportPlan } from "@/components/plans/import-plan";
import { PlanOutline } from "@/components/plans/plan-outline";
import type { Block } from "@/lib/plans/outline";

// UC41 e UC42 (#135, #138): o que as ações do servidor mandam ao banco e o que as telas mostram.

const rpc = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/subjects/load", () => ({ requireSession: async () => ({ supabase: { rpc }, userId: "eu" }) }));

const SUBJECT = "0b0f6f0e-5a55-4a35-9d3e-0f6f5b1f2c11";
const KEY = "2f6d0c8e-3c5b-4f0a-8b43-6c9a4b7e1d22";
const PLAN = "7c1e4a7b-9b1d-4d5c-a1f3-5e2d8c6b9f33";
const raw = JSON.stringify({ schema_version: 1, title: "Física", blocks: [{ id: PLAN, title: "Cinemática", status: "done" }] });
const input = { subjectId: SUBJECT, key: KEY, raw, keepProgress: false };

beforeEach(() => rpc.mockReset());

describe("UC41: conferir e importar", () => {
  it("conferir não grava nada e devolve uma chave por prévia", async () => {
    const [a, b] = [await checkPlan(raw), await checkPlan(raw)];
    expect(rpc).not.toHaveBeenCalled();
    expect("key" in a && "key" in b && a.key !== b.key).toBe(true);
    expect(await checkPlan("{}")).toHaveProperty("problem");
  });

  it("confere de novo ao gravar, manda só o conteúdo e abre o plano", async () => {
    rpc.mockResolvedValue({ data: { status: "ok", plan_id: PLAN }, error: null });
    await expect(importPlan(input)).rejects.toMatchObject({ digest: expect.stringContaining(`/planos/${PLAN}?importado=1`) });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("import_study_plan", {
      p_import_key: KEY,
      p_subject_id: SUBJECT,
      p_plan: '{"title":"Física","blocks":[{"title":"Cinemática","status":"done"}]}',
      p_keep_progress: false,
    });
  });

  it("entrada ruim não chega ao banco", async () => {
    for (const bad of [{ ...input, subjectId: "x" }, { ...input, key: "" }, { ...input, raw: "{}" }]) {
      expect((await importPlan(bad)).tone).toBe("danger");
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["subject_unavailable", "daily_limit", "plan_limit", "undone", "inesperado"])("recusa do banco vira aviso: %s", async (status) => {
    rpc.mockResolvedValue({ data: { status }, error: null });
    expect((await importPlan(input)).title).not.toBe("");
  });

  it("erro do banco não aparece na tela", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "segredo" } });
    expect(JSON.stringify(await importPlan(input))).not.toContain("segredo");
  });
});

describe("UC42: desfazer", () => {
  it("apagou (ou já não existia): volta para a matéria", async () => {
    for (const data of ["ok", "unavailable"]) {
      rpc.mockResolvedValue({ data, error: null });
      await expect(undoImport(PLAN, SUBJECT)).rejects.toMatchObject({ digest: expect.stringContaining(`/materias/${SUBJECT}?desfeito=1`) });
    }
  });

  it("com progresso, diz por que não pode", async () => {
    rpc.mockResolvedValue({ data: "has_progress", error: null });
    expect(await undoImport(PLAN, SUBJECT)).toMatchObject({ tone: "warning", detail: "Você já começou este plano." });
  });
});

describe("UC41: telas", () => {
  const blocks: Block[] = [
    { title: "<img src=x>", section: "P1", subblocks: [{ code: "1.1", title: "Velocidade", status: "done", estimated_minutes: 20 }, { title: "Extra", optional: true }] },
    { title: "Revisão", section: "P1", counts_progress: false },
  ];
  const html = (showStatus: boolean) => renderToStaticMarkup(h(PlanOutline, { blocks, showStatus, color: "#7dd3fc" }));

  it("blocos começam fechados, texto é escapado e não há estilo inline", () => {
    expect(html(true)).toContain("<details");
    expect(html(true)).not.toMatch(/<details[^>]* open|<img|style=/);
    expect(html(true).match(/>P1</g)).toHaveLength(1);
    expect(html(true)).toContain("fora da conta do progresso");
  });

  it("plano novo não mostra estado; em andamento mostra em palavras", () => {
    expect(html(false)).not.toContain("Concluído");
    expect(html(true)).toContain("Concluído");
  });

  it("importar tem rótulo em cada entrada e não envia nada sozinho", () => {
    const out = renderToStaticMarkup(h(ImportPlan, { subject: { id: SUBJECT, name: "Física", color: "#7dd3fc" } }));
    expect(out).toContain("Plano em JSON");
    expect(out.match(/type="radio"/g)).toHaveLength(2);
    expect(out).toContain("Copiar instruções para a IA");
    expect(out).not.toMatch(/style=|<form/);
  });
});
