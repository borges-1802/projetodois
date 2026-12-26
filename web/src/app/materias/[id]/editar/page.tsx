import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArchiveForm } from "@/components/subjects/archive-form";
import { SubjectForm } from "@/components/subjects/forms";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { subjectColor } from "@/lib/subjects/colors";
import { minutesToHoursField } from "@/lib/subjects/format";
import { loadSubject } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Editar matéria" };

type Params = Promise<{ id: string }>;

export default function EditSubjectPage({ params }: { params: Params }) {
  return (
    <Page>
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Editor params={params} />
      </Suspense>
    </Page>
  );
}

async function Editor({ params }: { params: Params }) {
  const { id } = await params;
  const { subject, semesters } = (await loadSubject(id)) ?? notFound();
  // O semestre atual da matéria entra na lista mesmo arquivado; os outros só se estiverem abertos.
  const options = semesters
    .filter((s) => s.archived_at === null || s.id === subject.semester_id)
    .map((s) => ({ id: s.id, name: s.archived_at ? `${s.name} (arquivado)` : s.name }));

  return (
    <>
      <PageHeader title="Editar matéria" side={{ href: `/materias/${id}`, label: "Cancelar" }} />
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
      <ArchiveForm kind="subject" id={subject.id} archived={subject.archived_at !== null} />
    </>
  );
}
