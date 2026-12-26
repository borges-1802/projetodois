import type { Person } from "./identity";
import { summaryOf, type Progress, type Status } from "@/lib/plans/outline";

// plan_progress(): uma linha por bloco que conta no progresso.
export type ProgressRow = {
  plan_id: string;
  subject_id: string;
  plan_title: string;
  block_id: string;
  block_position: number;
  block_title: string;
  status: Status;
  done: number;
  total: number;
};
export type SharedRow = { id: string; subject_id: string; title: string };
export type PlanSubject = { id: string; name: string; color: string };

export type OtherPlan = {
  id: string;
  title: string;
  subject: string;
  color: string | null;
  // nulo: plano compartilhado só com blocos de apoio
  progress: Progress | null;
  blocks: { id: string; number: string; title: string; status: Status; done: number; total: number }[];
  shared: boolean;
};
export type OtherPlans = { person: Person; plans: OtherPlan[] };

export function buildPlans(rows: ProgressRow[], shared: SharedRow[], subjects: PlanSubject[]): OtherPlan[] {
  const subjectOf = new Map(subjects.map((subject) => [subject.id, subject]));
  const heads = new Map(rows.map((row) => [row.plan_id, { id: row.plan_id, title: row.plan_title, subject_id: row.subject_id }]));
  for (const plan of shared) if (!heads.has(plan.id)) heads.set(plan.id, plan);

  return [...heads.values()].map((plan) => {
    const blocks = rows
      .filter((row) => row.plan_id === plan.id)
      .map((row) => ({
        id: row.block_id,
        number: String(row.block_position),
        title: row.block_title,
        status: row.status,
        done: row.done,
        total: row.total,
      }));
    const subject = subjectOf.get(plan.subject_id);
    return {
      id: plan.id,
      title: plan.title,
      subject: subject?.name ?? "Matéria",
      color: subject?.color ?? null,
      progress: blocks.length ? summaryOf(blocks) : null,
      blocks,
      shared: shared.some((row) => row.id === plan.id),
    };
  });
}
