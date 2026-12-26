import "server-only";

import { assignIdentities } from "./identity";
import { buildPlans, type OtherPlans, type PlanSubject, type ProgressRow, type SharedRow } from "./plans";
import { requireSession } from "@/lib/subjects/load";

// UC11: os planos da outra pessoa. O banco só devolve o que ela deixa ver: o progresso por plan_progress(), e o plano em
// si pelo RLS, quando compartilhado. "failed" = não carregou; nulo = ainda não há outra pessoa.
export async function loadOtherPlans(): Promise<OtherPlans | null | "failed"> {
  const { supabase, userId } = await requireSession();
  const profiles = await supabase.from("profiles").select("user_id, display_name, created_at");
  if (profiles.error) return "failed";
  const person = assignIdentities(profiles.data).find((one) => one.userId !== userId);
  if (!person) return null;

  const [progress, shared, subjects] = await Promise.all([
    supabase
      .rpc("plan_progress")
      .select("plan_id, subject_id, plan_title, block_id, block_position, block_title, status, done, total")
      .eq("user_id", person.userId),
    supabase.from("study_plans").select("id, subject_id, title").eq("user_id", person.userId).order("created_at"),
    supabase.from("subjects").select("id, name, color").eq("user_id", person.userId),
  ]);
  if (progress.error || shared.error || subjects.error) return "failed";
  return {
    person,
    plans: buildPlans(progress.data as unknown as ProgressRow[], shared.data as SharedRow[], subjects.data as PlanSubject[]),
  };
}
