import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveForm } from "@/components/subjects/archive-form";
import { SubjectForm } from "@/components/subjects/forms";
import { ButtonLink } from "@/components/ui/button-link";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { success } from "@/lib/forms/notice";
import { loadPlansOf } from "@/lib/plans/load";
import { sizeOf } from "@/lib/plans/outline";
import { subjectColor } from "@/lib/subjects/colors";
import { minutesToHoursField } from "@/lib/subjects/format";
import { loadMine } from "@/lib/subjects/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Matéria" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ desfeito?: string }> };

export default function SubjectPage(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <Suspense fallback={<Waiting label="Carregando a matéria" />}>
        <Subject {...props} />
      </Suspense>
    </main>
  );
}

async function Subject({ params, searchParams }: Props) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();

  // loadMine já filtra pelo dono: matéria de outra pessoa (mesmo do grupo, que o RLS deixa ler) não aparece aqui.
  const [{ semesters, subjects }, plans] = await Promise.all([loadMine(), loadPlansOf(id)]);
  const subject = subjects.find((s) => s.id === id);
  if (!subject) notFound();

  const { desfeito } = await searchParams;
  const archived = subject.archived_at !== null;
  const semesterArchived = semesters.find((s) => s.id === subject.semester_id)?.archived_at != null;
  // O semestre atual da matéria entra na lista mesmo arquivado; os outros só se estiverem abertos.
  const options = semesters
    .filter((s) => s.archived_at === null || s.id === subject.semester_id)
    .map((s) => ({ id: s.id, name: s.archived_at ? `${s.name} (arquivado)` : s.name }));

  return (
    <>
      <PageHeader title={subject.name} href="/materias" link="Voltar" />
      {desfeito === "1" && <Notice message={success("Importação desfeita", "O plano foi apagado.")} />}

      <section aria-labelledby="planos" className="space-y-3">
        <h2 id="planos" className="font-display text-heading">
          Planos
        </h2>
        {plans.length > 0 ? (
          <ul>
            {plans.map((plan) => (
              <li key={plan.id}>
                <Link href={`/planos/${plan.id}`} className="group block min-h-11 py-2">
                  <span className="block font-semibold wrap-anywhere underline-offset-4 group-hover:underline">{plan.title}</span>
                  <span className="text-caption text-ink-muted">{sizeOf(plan.blocks)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          !archived &&
          !semesterArchived && (
            <p className="text-ink-muted">Nenhum plano ainda. Um plano divide a matéria em blocos e itens, na ordem de estudo.</p>
          )
        )}
        {archived || semesterArchived ? (
          <p className="text-ink-muted">
            {archived ? "Esta matéria está arquivada. Desarquive" : "O semestre desta matéria está arquivado. Desarquive"} para importar um plano.
          </p>
        ) : (
          <ButtonLink href={`/materias/${subject.id}/importar`} variant="secondary">
            Importar plano
          </ButtonLink>
        )}
      </section>

      <h2 className="font-display text-heading">Dados da matéria</h2>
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
