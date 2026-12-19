import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { SubjectRow } from "@/components/subjects/subject-row";
import { ButtonLink } from "@/components/ui/button-link";
import { Chip } from "@/components/ui/chip";
import { formatDateBr, orderSemesters, todayIn } from "@/lib/subjects/format";
import { loadMine } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Matérias" };

type SearchParams = Promise<{ arquivadas?: string; erro?: string }>;

export default function SubjectsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Matérias</h1>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Início
        </Link>
      </header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-md bg-surface" />}>
        <SubjectList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SubjectList({ searchParams }: { searchParams: SearchParams }) {
  const { arquivadas, erro } = await searchParams;
  const showArchived = arquivadas === "1";
  const { semesters, subjects, timezone } = await loadMine();
  const visible = orderSemesters(semesters, todayIn(timezone), showArchived);

  return (
    <>
      {erro === "1" && (
        <p role="alert" className="rounded-md bg-danger-tint px-4 py-3 text-body text-danger-text">
          Não foi possível concluir. Tente de novo.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <ButtonLink href="/materias/semestre/novo" variant="secondary">
          Novo semestre
        </ButtonLink>
        {/* GET sem JavaScript: liga e desliga o filtro pela URL */}
        <form method="get" action="/materias">
          {!showArchived && <input type="hidden" name="arquivadas" value="1" />}
          <Chip type="submit" selected={showArchived}>
            Mostrar arquivadas
          </Chip>
        </form>
      </div>

      {visible.length === 0 && (
        <section className="space-y-4">
          <p className="text-body text-ink-muted">
            {semesters.length === 0
              ? "Crie um semestre para começar a cadastrar as matérias."
              : "Nenhum semestre ativo. Use “Mostrar arquivadas” ou crie um novo."}
          </p>
        </section>
      )}

      {visible.map((semester) => {
        const items = subjects.filter((s) => s.semester_id === semester.id && (showArchived || s.archived_at === null));
        return (
          <section key={semester.id} className="space-y-2" aria-labelledby={`sem-${semester.id}`}>
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <h2 id={`sem-${semester.id}`} className="line-clamp-2 font-display text-heading">
                  {semester.name}
                </h2>
                <p className="text-caption text-ink-muted">
                  {formatDateBr(semester.starts_on)} a {formatDateBr(semester.ends_on)}
                  {semester.archived_at ? " · Arquivado" : ""}
                </p>
              </div>
              <Link
                href={`/materias/semestre/${semester.id}`}
                className="inline-flex min-h-11 shrink-0 items-center rounded-md px-3 text-label text-primary-text hover:bg-surface-inset"
              >
                Editar
              </Link>
            </div>

            {items.length === 0 ? (
              <p className="py-2 text-body text-ink-muted">Nenhuma matéria neste semestre.</p>
            ) : (
              <ul>
                {items.map((subject) => (
                  <SubjectRow
                    key={subject.id}
                    id={subject.id}
                    name={subject.name}
                    color={subject.color}
                    weeklyGoalMinutes={subject.weekly_goal_minutes}
                    teacher={subject.teacher}
                    archived={subject.archived_at !== null}
                  />
                ))}
              </ul>
            )}

            {semester.archived_at === null && (
              <div className="pt-2">
                <ButtonLink href={`/materias/nova?semestre=${semester.id}`} variant="ghost">
                  Nova matéria
                </ButtonLink>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
