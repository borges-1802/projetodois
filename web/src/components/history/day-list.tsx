import Link from "next/link";
import { ButtonLink } from "@/components/ui/button-link";
import { cn } from "@/lib/cn";
import type { DaySession } from "@/lib/history/load";
import { addDays, formatDuration } from "@/lib/history/time";
import { subjectColor } from "@/lib/subjects/colors";
import { formatDateBr } from "@/lib/subjects/format";

export function DayList({
  day,
  today,
  sessions,
  totalMs,
  showArchived,
}: {
  day: string;
  today: string;
  sessions: DaySession[];
  totalMs: number;
  showArchived: boolean;
}) {
  const href = (target: string, archived = showArchived) => `/hoje?dia=${target}${archived ? "&arquivadas=1" : ""}`;

  return (
    <section aria-labelledby="day-title" className="space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="day-title" className="font-display text-heading">
          {day === today ? "Sessões de hoje" : `Sessões de ${formatDateBr(day)}`}
        </h2>
        <p className="whitespace-nowrap font-display text-title tabular-nums">{totalMs > 0 ? formatDuration(totalMs) : "0 min"}</p>
      </div>

      <nav aria-label="Outros dias" className="flex justify-between">
        <ButtonLink href={href(addDays(day, -1))} variant="secondary">
          Dia anterior
        </ButtonLink>
        {day < today && (
          <ButtonLink href={href(addDays(day, 1))} variant="secondary">
            Dia seguinte
          </ButtonLink>
        )}
      </nav>

      {sessions.length === 0 ? (
        <p className="text-body text-ink-muted">Nenhuma sessão encerrada neste dia.</p>
      ) : (
        <ul>
          {sessions.map((session) => (
            <li key={session.id} className={cn(session.archived && "opacity-70")}>
              <Link href={`/hoje/sessao/${session.id}`} className="group grid grid-cols-[3.5rem_minmax(0,1fr)]">
                <span className="pt-3.5 pr-3 text-right text-caption text-ink-muted tabular-nums">{session.from}</span>
                <span
                  className={cn(
                    "flex min-h-14 items-start justify-between gap-4 border-l-[0.375rem] py-3 pl-3",
                    subjectColor(session.subjectColor).margin,
                  )}
                >
                  <span className="min-w-0">
                    <span className="block wrap-anywhere text-body-strong underline-offset-4 group-hover:underline">{session.subjectName}</span>
                    <span className="block text-caption text-ink-muted">
                      {[`até ${session.to}`, session.edited && "editada", session.archived && "arquivada"].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">{formatDuration(session.activeMs)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <ButtonLink href={href(day, !showArchived)} variant="secondary">
        {showArchived ? "Esconder arquivadas" : "Mostrar arquivadas"}
      </ButtonLink>
    </section>
  );
}
