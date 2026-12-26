"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { danger, SAVE_FAILED, warning, type NoticeMessage } from "@/lib/forms/notice";
import { parsePlan, toDatabase, type Plan, type PlanProblem } from "@/lib/plans/contract";
import type { SaveResult } from "@/lib/plans/note-saver";
import { cleanNote, NOTE_MAX } from "@/lib/plans/note";
import { COLUMNS, visibilitySchema, type Visibility } from "@/lib/plans/visibility";
import { PRIVACY_ERROR } from "@/lib/privacy/settings";
import { requireSession } from "@/lib/subjects/load";
import { idSchema } from "@/lib/subjects/schema";

// UC41 e UC42. A tela manda o texto de novo ao confirmar, e ele é conferido de novo: a prévia que está no navegador
// nunca é gravada. Dono, matéria e limites são do banco (import_study_plan).

// A chave identifica esta prévia: confirmar duas vezes com a mesma chave cria um plano só.
export type CheckResult = { plan: Plan; key: string } | { problem: PlanProblem };

const rawSchema = z.string();

export async function checkPlan(raw: string): Promise<CheckResult> {
  await requireSession();
  const parsed = parsePlan(rawSchema.parse(raw));
  return parsed.ok ? { plan: parsed.plan, key: randomUUID() } : { problem: parsed.problem };
}

const importSchema = z.object({ subjectId: idSchema, key: idSchema, raw: z.string(), keepProgress: z.boolean() });

const REFUSED: Record<string, NoticeMessage> = {
  subject_unavailable: danger("Esta matéria não aceita planos", "Ela ou o semestre pode estar arquivado."),
  daily_limit: warning("Limite de 20 importações por dia", "Tente de novo amanhã."),
  plan_limit: warning("Limite de 100 planos", "Não dá para criar outro."),
  undone: warning("Este plano já foi desfeito", "Comece uma nova importação."),
};

export async function importPlan(input: z.input<typeof importSchema>): Promise<NoticeMessage> {
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return SAVE_FAILED;
  const { subjectId, key, raw, keepProgress } = parsed.data;
  const checked = parsePlan(raw);
  if (!checked.ok) return danger(checked.problem.title, "Volte e corrija.");

  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc("import_study_plan", {
    p_import_key: key,
    p_subject_id: subjectId,
    p_plan: toDatabase(checked.plan),
    p_keep_progress: keepProgress,
  });
  if (error) return SAVE_FAILED;
  const result = data as { status: string; plan_id?: string } | null;
  if (result?.status !== "ok" || !result.plan_id) return REFUSED[result?.status ?? ""] ?? SAVE_FAILED;
  redirect(`/planos/${result.plan_id}?importado=1`, RedirectType.replace);
}

export async function undoImport(planId: string, subjectId: string): Promise<NoticeMessage> {
  const ids = z.tuple([idSchema, idSchema]).safeParse([planId, subjectId]);
  if (!ids.success) return SAVE_FAILED;
  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc("undo_plan_import", { p_plan_id: ids.data[0] });
  if (error) return SAVE_FAILED;
  if (data === "has_progress") return warning("Não dá mais para desfazer", "Você já começou este plano.");
  if (data === "has_notes") return warning("Não dá para desfazer com anotações", "Apague as anotações deste plano antes.");
  // 'unavailable': o plano não existe mais, por exemplo porque a resposta da primeira tentativa se perdeu
  redirect(`/materias/${ids.data[1]}?desfeito=1`, RedirectType.replace);
}

// ---------------------------------------------------------------------------
// UC45: marcar um item (bloco sem itens, ou sub-bloco). O dono e as datas são do banco.

const TABLE = { block: "study_blocks", subblock: "study_subblocks" } as const;
const statusSchema = z.enum(["pending", "studying", "done"]);

const markSchema = z.object({
  kind: z.enum(["block", "subblock"]),
  id: idSchema,
  // o estado que a pessoa via ao tocar: se já é outro, nada muda
  from: statusSchema,
  to: statusSchema,
  // só no desfazer: o momento da mudança que ele desfaz, como o servidor devolveu
  changedAt: z.iso.datetime({ offset: true }).optional(),
});

export type MarkInput = z.input<typeof markSchema>;
export type MarkResult = { status: "ok"; changedAt: string } | { status: "changed" } | { status: "failed" };

export async function markItem(input: MarkInput): Promise<MarkResult> {
  const parsed = markSchema.safeParse(input);
  if (!parsed.success) return { status: "failed" };
  const { kind, id, from, to, changedAt } = parsed.data;

  const { supabase, userId } = await requireSession();
  let change = supabase.from(TABLE[kind]).update({ status: to }).eq("id", id).eq("user_id", userId).eq("status", from);
  if (changedAt) change = change.eq("updated_at", changedAt);
  const { data, error } = await change.select("updated_at").maybeSingle();
  // a lista volta com o que está no banco, tenha dado certo ou não
  refresh();
  if (error) return { status: "failed" };
  if (data) return { status: "ok", changedAt: data.updated_at };
  if (changedAt) return { status: "changed" };

  // toque repetido, ou a resposta anterior se perdeu: já está como a pessoa quer
  const now = await supabase.from(TABLE[kind]).select("status, updated_at").eq("id", id).eq("user_id", userId).maybeSingle();
  return now.data?.status === to ? { status: "ok", changedAt: now.data.updated_at } : { status: "changed" };
}

// UC11: o que a outra pessoa vê deste plano. O banco aplica a regra; aqui só se grava a escolha da própria pessoa.

export async function setPlanVisibility(planId: string, shown: Visibility): Promise<NoticeMessage | null> {
  const parsed = z.tuple([idSchema, visibilitySchema]).safeParse([planId, shown]);
  if (!parsed.success) return PRIVACY_ERROR;
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("study_plans")
    .update(COLUMNS[parsed.data[1]])
    .eq("id", parsed.data[0])
    .eq("user_id", userId)
    .select("id");
  // sem linha alterada o banco não reclama: sem esta conferência a tela diria que ocultou sem ter ocultado
  if (error || data?.length !== 1) return PRIVACY_ERROR;
  refresh();
  return null;
}

// UC11: anotação privada. O banco confere o dono, o tamanho e se outra tela mudou o texto.

const noteSchema = z.object({
  kind: z.enum(["block", "subblock"]),
  id: idSchema,
  body: z.string().max(NOTE_MAX),
  version: idSchema.nullable(),
});

export async function saveNote(input: z.input<typeof noteSchema>): Promise<SaveResult> {
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return { status: "failed" };
  const { kind, id, body, version } = parsed.data;

  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc("save_study_note", {
    p_block_id: kind === "block" ? id : null,
    p_subblock_id: kind === "subblock" ? id : null,
    p_body: cleanNote(body),
    p_version: version,
  });
  if (error) return { status: "failed" };
  const result = data as { status: string; version: string | null; body?: string };
  if (result.status === "ok") return { status: "ok", version: result.version };
  if (result.status === "conflict") {
    return { status: "conflict", note: result.version === null ? null : { body: result.body ?? "", version: result.version } };
  }
  return { status: "unavailable" };
}
