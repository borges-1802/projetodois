import { ButtonLink } from "@/components/ui/button-link";
import { SessionRow } from "./session-row";
import type { DaySession } from "@/lib/history/load";
import { addDays, formatDuration } from "@/lib/history/time";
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
        <p className="whitespace-nowrap font-display text-heading tabular-nums">{totalMs > 0 ? formatDuration(totalMs) : "0 min"}</p>
      </div>

      {sessions.length === 0 ? (
        <p className="text-body text-ink-muted">{day === today ? "Nenhuma sessão ainda." : "Nenhuma sessão neste dia."}</p>
      ) : (
        <ul>
          {sessions.map((session) => (
            <SessionRow
              key={session.id}
              id={session.id}
              when={session.from}
              color={session.subjectColor}
              title={session.subjectName}
              detail={[`até ${session.to}`, session.edited && "editada", session.archived && "arquivada"].filter(Boolean).join(", ")}
              duration={formatDuration(session.activeMs)}
              faded={session.archived}
            />
          ))}
        </ul>
      )}

      <nav aria-label="Outros dias" className="flex flex-wrap gap-x-7">
        <ButtonLink href={href(addDays(day, -1))} variant="secondary" keepScroll>
          Dia anterior
        </ButtonLink>
        {day < today && (
          <ButtonLink href={href(addDays(day, 1))} variant="secondary">
            Dia seguinte
          </ButtonLink>
        )}
        <ButtonLink href={href(day, !showArchived)} variant="secondary" keepScroll>
          {showArchived ? "Esconder arquivadas" : "Mostrar arquivadas"}
        </ButtonLink>
      </nav>
    </section>
  );
}
