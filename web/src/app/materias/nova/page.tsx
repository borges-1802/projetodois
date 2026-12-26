import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SubjectForm } from "@/components/subjects/forms";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadMine } from "@/lib/subjects/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Nova matéria" };

type SearchParams = Promise<{ semestre?: string }>;

export default function NewSubjectPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Nova matéria" href="/materias" link="Cancelar" />
      <Suspense fallback={<Waiting label="Carregando" />}>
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
