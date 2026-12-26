import "server-only";

import { requireSession } from "@/lib/subjects/load";
import type { Block, Item, Note } from "./outline";

const ITEM = "id, position, code, title, priority, estimated_minutes, status, created_at, updated_at, study_notes(body, version)";

// O PostgREST devolve a anotação como objeto ou como lista, conforme entende a chave: aqui é sempre no máximo uma.
type Row = { position: number; created_at: string; updated_at: string; study_notes: Note | Note[] | null };
type BlockRow = Block & Row & { study_subblocks: (Item & Row)[] };

const inOrder = <T extends Row>(rows: T[]) => [...rows].sort((a, b) => a.position - b.position);
const noteOf = (row: Row) => [row.study_notes].flat()[0] ?? null;

// Só os planos da própria pessoa: o RLS também deixa ler os que o outro compartilhou.
export async function loadPlansOf(subjectId: string): Promise<{ id: string; title: string; blocks: Block[] }[]> {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("study_plans")
    .select("id, title, study_blocks(title, status, position, counts_progress, study_subblocks(title, status, optional))")
    .eq("user_id", userId)
    .eq("subject_id", subjectId)
    .is("archived_at", null)
    .order("created_at");
  if (error) throw new Error("Não foi possível carregar os planos.");
  return data.map((plan) => ({
    id: plan.id,
    title: plan.title,
    blocks: [...plan.study_blocks]
      .sort((a, b) => a.position - b.position)
      .map((block) => ({ title: block.title, status: block.status, counts_progress: block.counts_progress, subblocks: block.study_subblocks })),
  }));
}

export async function loadPlan(id: string) {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("study_plans")
    .select(
      `id, title, notes, subject_id, subjects(name, color),
       study_blocks(${ITEM}, section, materials, notes, counts_progress, study_subblocks(${ITEM}, details, optional))`,
    )
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar o plano.");
  if (!data) return null;

  const rows = inOrder(data.study_blocks as unknown as BlockRow[]);
  const subject = data.subjects as unknown as { name: string; color: string } | null;
  return {
    id: data.id as string,
    title: data.title as string,
    notes: data.notes as string | null,
    subject: { id: data.subject_id as string, name: subject?.name ?? "Matéria", color: subject?.color ?? null },
    // a mesma conferência que o banco faz para deixar desfazer
    untouched: [...rows, ...rows.flatMap((block) => block.study_subblocks)].every((row) => row.updated_at === row.created_at),
    blocks: rows.map(
      (block): Block => ({
        ...pick(block),
        section: block.section,
        materials: block.materials,
        notes: block.notes,
        counts_progress: block.counts_progress,
        subblocks: inOrder(block.study_subblocks).map((item) => ({ ...pick(item), details: item.details, optional: item.optional })),
      }),
    ),
  };
}

const pick = (row: Item & Row): Item => ({
  id: row.id,
  code: row.code,
  title: row.title,
  priority: row.priority,
  estimated_minutes: row.estimated_minutes,
  status: row.status,
  note: noteOf(row),
});

export type SubjectNote = { id: string; planId: string; itemId: string; code: string | null; body: string };

// As anotações da pessoa nos planos abertos da matéria, da mais nova para a mais antiga.
export async function loadNotesOf(planIds: string[]): Promise<SubjectNote[]> {
  if (planIds.length === 0) return [];
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("study_notes")
    .select("id, body, block_id, subblock_id, study_blocks(code, plan_id), study_subblocks(code, study_blocks(plan_id))")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(300);
  if (error) throw new Error("Não foi possível carregar as anotações.");

  type NoteRow = {
    id: string;
    body: string;
    block_id: string | null;
    subblock_id: string | null;
    study_blocks: { code: string | null; plan_id: string } | null;
    study_subblocks: { code: string | null; study_blocks: { plan_id: string } } | null;
  };
  return (data as unknown as NoteRow[])
    .map((note) => ({
      id: note.id,
      planId: note.study_blocks?.plan_id ?? note.study_subblocks?.study_blocks.plan_id ?? "",
      itemId: note.block_id ?? note.subblock_id ?? "",
      code: (note.study_blocks ?? note.study_subblocks)?.code ?? null,
      body: note.body.length > 300 ? `${note.body.slice(0, 300)}…` : note.body,
    }))
    .filter((note) => planIds.includes(note.planId));
}
