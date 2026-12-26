import "server-only";

import { requireSession } from "@/lib/subjects/load";
import type { Block, Item } from "./outline";

const ITEM = "position, code, title, estimated_minutes, status, created_at, updated_at";

type Row = { position: number; created_at: string; updated_at: string };
type BlockRow = Block & Row & { study_subblocks: (Item & Row)[] };

const inOrder = <T extends Row>(rows: T[]) => [...rows].sort((a, b) => a.position - b.position);

// Só os planos da própria pessoa: o RLS também deixa ler os que o outro compartilhou.
export async function loadPlansOf(subjectId: string): Promise<{ id: string; title: string; blocks: Block[] }[]> {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("study_plans")
    .select("id, title, study_blocks(title, study_subblocks(title))")
    .eq("user_id", userId)
    .eq("subject_id", subjectId)
    .is("archived_at", null)
    .order("created_at");
  if (error) throw new Error("Não foi possível carregar os planos.");
  return data.map((plan) => ({
    id: plan.id,
    title: plan.title,
    blocks: plan.study_blocks.map((block) => ({ title: block.title, subblocks: block.study_subblocks })),
  }));
}

export async function loadPlan(id: string) {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("study_plans")
    .select(
      `id, title, subject_id, subjects(color),
       study_blocks(${ITEM}, section, counts_progress, study_subblocks(${ITEM}, optional))`,
    )
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar o plano.");
  if (!data) return null;

  const rows = inOrder(data.study_blocks as unknown as BlockRow[]);
  const subject = data.subjects as unknown as { color: string } | null;
  return {
    id: data.id as string,
    title: data.title as string,
    subjectId: data.subject_id as string,
    color: subject?.color ?? null,
    // a mesma conferência que o banco faz para deixar desfazer
    untouched: [...rows, ...rows.flatMap((block) => block.study_subblocks)].every((row) => row.updated_at === row.created_at),
    blocks: rows.map((block): Block => ({ ...block, subblocks: inOrder(block.study_subblocks) })),
  };
}
