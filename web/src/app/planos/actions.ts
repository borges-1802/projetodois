"use server";

import { randomUUID } from "node:crypto";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { danger, SAVE_FAILED, warning, type NoticeMessage } from "@/lib/forms/notice";
import { parsePlan, toDatabase, type Plan, type PlanProblem } from "@/lib/plans/contract";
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
  // 'unavailable': o plano não existe mais, por exemplo porque a resposta da primeira tentativa se perdeu
  redirect(`/materias/${ids.data[1]}?desfeito=1`, RedirectType.replace);
}
