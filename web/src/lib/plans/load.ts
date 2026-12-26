import "server-only";

import { assignIdentities } from "@/lib/juntos/identity";
import { requireSession } from "@/lib/subjects/load";
import type { Block, Item, Note } from "./outline";
import { visibilityOf, type Visibility } from "./visibility";

const ITEM = "id, position, code, title, priority, estimated_minutes, status";
const OWN_ITEM = `${ITEM}, created_at, updated_at, study_notes(body, version)`;
const BLOCK_TEXTS = "section, materials, notes, counts_progress";

// O PostgREST devolve a anotação como objeto ou como lista, conforme entende a chave: aqui é sempre no máximo uma.
type Row = { position: number; created_at: string; updated_at: string; study_notes?: Note | Note[] | null };
type BlockRow = Block & Row & { study_subblocks: (Item & Row)[] };

const inOrder = <T extends Row>(rows: T[]) => [...rows].sort((a, b) => a.position - b.position);
const noteOf = (row: Row) => [row.study_notes].flat()[0] ?? null;

// Só os planos da própria pessoa: o RLS também deixa ler os que o outro compartilhou.
export async function loadPlansOf(subjectId: string): Promise<{ id: string; title: string; shown: Visibility; blocks: Block[] }[]> {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("study_plans")
    .select("id, title, is_hidden, share_content, study_blocks(title, status, position, counts_progress, study_subblocks(title, status, optional))")
    .eq("user_id", userId)
    .eq("subject_id", subjectId)
    .is("archived_at", null)
    .order("created_at");
  if (error) throw new Error("Não foi possível carregar os planos.");
  return data.map((plan) => ({
    id: plan.id,
    title: plan.title,
    shown: visibilityOf(plan),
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
      `id, title, notes, subject_id, is_hidden, share_content, archived_at, subjects(name, color, archived_at, semesters(archived_at)),
       study_blocks(${OWN_ITEM}, ${BLOCK_TEXTS}, study_subblocks(${OWN_ITEM}, details, optional))`,
    )
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar o plano.");
  if (!data) return null;

  const rows = inOrder(data.study_blocks as unknown as BlockRow[]);
  const subject = data.subjects as unknown as {
    name: string;
    color: string;
    archived_at: string | null;
    semesters: { archived_at: string | null } | null;
  } | null;
  return {
    id: data.id as string,
    title: data.title as string,
    notes: data.notes as string | null,
    subject: { id: data.subject_id as string, name: subject?.name ?? "Matéria", color: subject?.color ?? null },
    shown: visibilityOf(data),
    // arquivado, a outra pessoa não vê, qualquer que seja a escolha
    archived: [data, subject, subject?.semesters].some((row) => row?.archived_at),
    // a mesma conferência que o banco faz para deixar desfazer
    untouched: [...rows, ...rows.flatMap((block) => block.study_subblocks)].every((row) => row.updated_at === row.created_at),
    blocks: toBlocks(rows),
  };
}

// UC11: o plano que a outra pessoa compartilhou. Nulo para qualquer motivo: quem lê não sabe se foi ocultado, arquivado
// ou se nunca existiu. As anotações nem são pedidas.
export async function loadSharedPlan(id: string) {
  const { supabase, userId } = await requireSession();
  const [plan, profiles] = await Promise.all([
    supabase
      .from("study_plans")
      .select(
        `id, user_id, title, notes, subjects(name, color),
         study_blocks(${ITEM}, ${BLOCK_TEXTS}, study_subblocks(${ITEM}, details, optional))`,
      )
      .neq("user_id", userId)
      .eq("id", id)
      .maybeSingle(),
    supabase.from("profiles").select("user_id, display_name, created_at"),
  ]);
  if (plan.error || profiles.error) throw new Error("Não foi possível carregar o plano.");
  const data = plan.data as unknown as {
    user_id: string;
    title: string;
    notes: string | null;
    subjects: { name: string; color: string } | null;
    study_blocks: BlockRow[];
  } | null;
  const owner = assignIdentities(profiles.data).find((person) => person.userId === data?.user_id);
  if (!data || !owner) return null;
  return { title: data.title, notes: data.notes, owner, subject: data.subjects, blocks: toBlocks(inOrder(data.study_blocks)) };
}

const toBlocks = (rows: BlockRow[]) =>
  rows.map(
    (block): Block => ({
      ...pick(block),
      section: block.section,
      materials: block.materials,
      notes: block.notes,
      counts_progress: block.counts_progress,
      subblocks: inOrder(block.study_subblocks).map((item) => ({ ...pick(item), details: item.details, optional: item.optional })),
    }),
  );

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
