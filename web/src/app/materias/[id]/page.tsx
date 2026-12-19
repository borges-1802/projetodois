import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveSubject } from "@/app/materias/actions";
import { SubjectForm } from "@/components/subjects/forms";
import { Button } from "@/components/ui/button";
import { subjectColor } from "@/lib/subjects/colors";
import { minutesToHoursField } from "@/lib/subjects/format";
import { loadMine } from "@/lib/subjects/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Editar matéria" };

type Params = Promise<{ id: string }>;

export default function EditSubjectPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Editar matéria</h1>
        <Link href="/materias" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Cancelar
        </Link>
      </header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-md bg-surface" />}>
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
      <form action={archiveSubject} className="space-y-2">
        <input type="hidden" name="id" value={subject.id} />
        <input type="hidden" name="archived" value={archived ? "0" : "1"} />
        <Button type="submit" variant="secondary" fullWidth>
          {archived ? "Desarquivar matéria" : "Arquivar matéria"}
        </Button>
        <p className="text-caption text-ink-muted">Nada é apagado: a matéria sai das listas, mas o histórico fica.</p>
      </form>
    </>
  );
}
