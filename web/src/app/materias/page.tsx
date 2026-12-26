import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { SubjectIndex, SubjectMargin } from "@/components/subjects/subject-list";
import { ButtonLink } from "@/components/ui/button-link";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { ViewSwitch } from "@/components/ui/view-switch";
import { Waiting } from "@/components/ui/waiting";
import { ACTION_FAILED } from "@/lib/forms/notice";
import { formatDateBr, orderSemesters, todayIn } from "@/lib/subjects/format";
import { loadMine } from "@/lib/subjects/load";
import { readView } from "@/lib/views";

export const metadata: Metadata = { title: "Matérias" };

type SearchParams = Promise<{ arquivadas?: string; erro?: string }>;

export default function SubjectsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Matérias" />
      <Suspense fallback={<Waiting label="Carregando" />}>
        <SubjectList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SubjectList({ searchParams }: { searchParams: SearchParams }) {
  const { arquivadas, erro } = await searchParams;
  const showArchived = arquivadas === "1";
  const { semesters, subjects, timezone } = await loadMine();
  const view = readView((await cookies()).get("ver-materias")?.value);
  const visible = orderSemesters(semesters, todayIn(timezone), showArchived);
  const shown = subjects.filter((s) => showArchived || s.archived_at === null);
  const hasSubjects = visible.some((semester) => shown.some((s) => s.semester_id === semester.id));

  const sections = (List: typeof SubjectMargin) => (
    <div className="space-y-8">
      {visible.map((semester) => {
        const items = shown.filter((s) => s.semester_id === semester.id);
        return (
          <section key={semester.id} className="space-y-2" aria-labelledby={`sem-${semester.id}`}>
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <h2 id={`sem-${semester.id}`} className="line-clamp-2 font-display text-heading">
                  {semester.name}
                </h2>
                <p className="text-caption text-ink-muted">
                  {formatDateBr(semester.starts_on)} a {formatDateBr(semester.ends_on)}
                  {semester.archived_at ? ", arquivado" : ""}
                </p>
              </div>
              <ButtonLink href={`/materias/semestre/${semester.id}`} variant="secondary">
                Editar
              </ButtonLink>
            </div>

            {items.length === 0 ? (
              <p className="py-2 text-body text-ink-muted">Nenhuma matéria neste semestre.</p>
            ) : (
              <List subjects={items} />
            )}

            {semester.archived_at === null && (
              <ButtonLink href={`/materias/nova?semestre=${semester.id}`} variant="secondary">
                Nova matéria
              </ButtonLink>
            )}
          </section>
        );
      })}
    </div>
  );

  return (
    <>
      {erro === "1" && <Notice message={ACTION_FAILED} />}

      <div className="flex flex-wrap items-center gap-x-6">
        <ButtonLink href="/materias/semestre/novo" variant="secondary">
          Novo semestre
        </ButtonLink>
        <ButtonLink href={showArchived ? "/materias" : "/materias?arquivadas=1"} variant="secondary">
          {showArchived ? "Esconder arquivadas" : "Mostrar arquivadas"}
        </ButtonLink>
      </div>

      {visible.length === 0 && (
        <p className="text-body text-ink-muted">
          {semesters.length === 0
            ? "Crie um semestre para começar a cadastrar as matérias."
            : "Nenhum semestre ativo. Mostre as arquivadas ou crie um novo."}
        </p>
      )}

      {hasSubjects ? (
        <ViewSwitch view="ver-materias" label="Ver matérias como" names={["Margem", "Índice"]} initial={view}>
          {sections(SubjectMargin)}
          {sections(SubjectIndex)}
        </ViewSwitch>
      ) : (
        sections(SubjectMargin)
      )}
    </>
  );
}
