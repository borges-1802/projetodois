import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SubjectForm } from "@/components/subjects/forms";
import { loadMine } from "@/lib/subjects/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Nova matéria" };

type SearchParams = Promise<{ semestre?: string }>;

export default function NewSubjectPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Nova matéria</h1>
        <Link href="/materias" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Cancelar
        </Link>
      </header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-md bg-surface" />}>
        <Creator searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Creator({ searchParams }: { searchParams: SearchParams }) {
  const { semestre } = await searchParams;
  const { semesters } = await loadMine();

  // Matéria nova só entra em semestre não arquivado.
  const open = semesters.filter((s) => s.archived_at === null);
  if (open.length === 0) redirect("/materias/semestre/novo");

  const wanted = idSchema.safeParse(semestre).success ? semestre : undefined;
  const selected = open.find((s) => s.id === wanted)?.id ?? open[0].id;

  return (
    <SubjectForm
      semesters={open.map((s) => ({ id: s.id, name: s.name }))}
      initial={{ semester_id: selected, name: "", color: "#cbd5e1", weekly_goal_hours: "", teacher: "" }}
    />
  );
}
