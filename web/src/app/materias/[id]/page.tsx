import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SessionRow } from "@/components/history/session-row";
import { PlanProgress } from "@/components/plans/plan-progress";
import { ButtonLink } from "@/components/ui/button-link";
import { Notice } from "@/components/ui/notice";
import { Columns, Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { MathText } from "@/components/ui/rich-text";
import { Waiting } from "@/components/ui/waiting";
import { cn } from "@/lib/cn";
import { success } from "@/lib/forms/notice";
import { loadRecentOf } from "@/lib/history/load";
import { loadNotesOf, loadPlansOf, type SubjectNote } from "@/lib/plans/load";
import { progressOf, sizeOf } from "@/lib/plans/outline";
import { loadViewer } from "@/lib/plans/load-visibility";
import { seesText } from "@/lib/plans/visibility";
import { subjectColor } from "@/lib/subjects/colors";
import { formatMinutes } from "@/lib/subjects/format";
import { loadSubject } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Matéria" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ desfeito?: string }> };

const NOTES_SHOWN = 5;

export default function SubjectPage(props: Props) {
  return (
    <Page wide>
      <Suspense fallback={<Waiting label="Carregando a matéria" shape="subject" />}>
        <Subject {...props} />
      </Suspense>
    </Page>
  );
}

async function Subject({ params, searchParams }: Props) {
  const { id } = await params;
  const { subject, semester } = (await loadSubject(id)) ?? notFound();
  const [plans, sessions, viewer, { desfeito }] = await Promise.all([loadPlansOf(id), loadRecentOf(id), loadViewer(), searchParams]);
  const notes = await loadNotesOf(plans.map((plan) => plan.id));

  const archived = subject.archived_at !== null;
  const closed = archived || semester?.archived_at != null;
  const goal = subject.weekly_goal_minutes === null ? "Sem meta semanal" : `Meta: ${formatMinutes(subject.weekly_goal_minutes)} por semana`;

  return (
    <>
      <PageHeader
        title={<span className={cn("marker text-title-lg", subjectColor(subject.color).mark)}>{subject.name}</span>}
        back={{ href: "/materias", label: "Matérias" }}
        side={{ href: `/materias/${id}/editar`, label: "Editar" }}
      />
      {desfeito === "1" && <Notice message={success("Importação desfeita", "O plano foi apagado.")} />}

      <Columns
        aside={
          <section aria-labelledby="sessoes" className="space-y-2">
            <h2 id="sessoes" className="font-display text-heading">
              Últimas sessões
            </h2>
            {sessions.length === 0 ? (
              <p className="text-ink-muted">Nenhuma sessão ainda.</p>
            ) : (
              <ul>
                {sessions.map((session) => (
                  <SessionRow
                    key={session.id}
                    id={session.id}
                    when={session.day}
                    color={subject.color}
                    title={`${session.from} às ${session.to}`}
                    duration={session.duration}
                  />
                ))}
              </ul>
            )}
          </section>
        }
      >
        <p className="text-ink-muted">
          {[goal, semester && `Semestre: ${semester.name}`, subject.teacher && `Com ${subject.teacher}`].filter(Boolean).join(". ")}.
        </p>

        <section aria-labelledby="planos" className="space-y-3">
          <h2 id="planos" className="font-display text-heading">
            Planos
          </h2>
          {plans.length > 0 ? (
            <ul className="space-y-6">
              {plans.map((plan) => {
                const progress = progressOf(plan.blocks);
                return (
                  <li key={plan.id}>
                    <Link href={`/planos/${plan.id}`} className="group block space-y-1">
                      <span className="flex min-h-11 items-center wrap-anywhere text-body-strong underline-offset-4 group-hover:underline">{plan.title}</span>
                      {progress ? (
                        <PlanProgress progress={progress} color={subject.color} />
                      ) : (
                        <span className="text-caption text-ink-muted">{sizeOf(plan.blocks)}</span>
                      )}
                    </Link>
                    {viewer && (
                      <p className="mt-1 text-caption text-ink-muted">
                        {seesText(viewer.name, closed || viewer.hiddenByPrivacy ? "nothing" : plan.shown)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            !closed && <p className="text-ink-muted">Nenhum plano ainda. Um plano divide a matéria em blocos e itens, na ordem de estudo.</p>
          )}
          {closed ? (
            <p className="text-ink-muted">
              {archived ? "Esta matéria está arquivada. Desarquive em Editar" : "O semestre desta matéria está arquivado. Desarquive"} para importar um
              plano.
            </p>
          ) : (
            <ButtonLink href={`/materias/${id}/importar`} variant={plans.length ? "secondary" : "primary"}>
              {plans.length ? "Importar outro plano" : "Importar plano"}
            </ButtonLink>
          )}
        </section>

        {notes.length > 0 && (
          <section aria-labelledby="anotacoes" className="space-y-2">
            <h2 id="anotacoes" className="font-display text-heading">
              Suas anotações
            </h2>
            <NoteList notes={notes.slice(0, NOTES_SHOWN)} />
            {notes.length > NOTES_SHOWN && (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-label text-primary-text hover:text-ink">
                  Mais {notes.length - NOTES_SHOWN}
                </summary>
                <NoteList notes={notes.slice(NOTES_SHOWN)} />
              </details>
            )}
            <p className="text-caption text-ink-muted">Só você lê. Tocar abre o item no plano.</p>
          </section>
        )}
      </Columns>
    </>
  );
}

function NoteList({ notes }: { notes: SubjectNote[] }) {
  return (
    <ul>
      {notes.map((note) => (
        <li key={note.id}>
          <Link href={`/planos/${note.planId}?item=${note.itemId}`} className="group grid grid-cols-[3rem_minmax(0,1fr)]">
            <span className="truncate pt-3 pr-3 text-right text-caption text-ink-muted tabular-nums">{note.code}</span>
            <span className="min-h-11 border-l-2 border-line-strong py-2.5 pl-4">
              <span className="line-clamp-2 wrap-anywhere underline-offset-4 group-hover:underline">
                <MathText text={note.body} />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
