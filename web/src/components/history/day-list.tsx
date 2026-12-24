import Link from "next/link";
import { cn } from "@/lib/cn";
import type { DaySession } from "@/lib/history/load";
import { addDays, formatDuration } from "@/lib/history/time";
import { subjectColor } from "@/lib/subjects/colors";
import { formatDateBr } from "@/lib/subjects/format";

const NAV = "inline-flex min-h-11 items-center rounded-md px-3 text-label text-primary-text hover:bg-surface-inset";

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
        <Link href={href(addDays(day, -1))} className={NAV}>
          Dia anterior
        </Link>
        {day < today && (
          <Link href={href(addDays(day, 1))} className={NAV}>
            Dia seguinte
          </Link>
        )}
      </nav>

      {sessions.length === 0 ? (
        <p className="text-body text-ink-muted">Nenhuma sessão encerrada neste dia.</p>
      ) : (
        <ul>
          {sessions.map((session) => (
            <li
              key={session.id}
              className={cn("border-b border-line border-l-4", subjectColor(session.subjectColor).margin, session.archived && "opacity-70")}
            >
              <Link href={`/hoje/sessao/${session.id}`} className="flex min-h-11 items-center justify-between gap-4 py-3 pl-4 hover:bg-surface-inset">
                <span className="min-w-0">
                  <span className="block wrap-break-word text-body-strong">{session.subjectName}</span>
                  <span className="block text-caption text-ink-muted">
                    {[`${session.from} às ${session.to}`, session.edited && "editada", session.archived && "arquivada"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-body tabular-nums">{formatDuration(session.activeMs)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link href={href(day, !showArchived)} className={NAV}>
        {showArchived ? "Esconder arquivadas" : "Mostrar arquivadas"}
      </Link>
    </section>
  );
}
