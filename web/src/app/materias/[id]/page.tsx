import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArchiveForm } from "@/components/subjects/archive-form";
import { SubjectForm } from "@/components/subjects/forms";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { subjectColor } from "@/lib/subjects/colors";
import { minutesToHoursField } from "@/lib/subjects/format";
import { loadMine } from "@/lib/subjects/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Editar matéria" };

type Params = Promise<{ id: string }>;

export default function EditSubjectPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Editar matéria" href="/materias" link="Cancelar" />
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: { params: Params }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();

  // loadMine já filtra pelo dono: matéria de outra pessoa (mesmo do grupo, que o RLS deixa ler) não aparece aqui.
  const { semesters, subjects } = await loadMine();
  const subject = subjects.find((s) => s.id === id);
  if (!subject) notFound();

  const archived = subject.archived_at !== null;
  // O semestre atual da matéria entra na lista mesmo arquivado; os outros só se estiverem abertos.
  const options = semesters
    .filter((s) => s.archived_at === null || s.id === subject.semester_id)
    .map((s) => ({ id: s.id, name: s.archived_at ? `${s.name} (arquivado)` : s.name }));

  return (
    <>
      <SubjectForm
        semesters={options}
        initial={{
          id: subject.id,
          semester_id: subject.semester_id,
          name: subject.name,
          color: subjectColor(subject.color).hex,
          weekly_goal_hours: minutesToHoursField(subject.weekly_goal_minutes),
          teacher: subject.teacher ?? "",
        }}
      />
      <ArchiveForm kind="subject" id={subject.id} archived={archived} />
    </>
  );
}
