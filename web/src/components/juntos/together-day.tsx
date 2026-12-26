import { ButtonLink } from "@/components/ui/button-link";
import { cn } from "@/lib/cn";
import { addDays, formatDuration } from "@/lib/history/time";
import type { PersonDay } from "@/lib/juntos/day";
import { subjectColor } from "@/lib/subjects/colors";
import { formatDateBr } from "@/lib/subjects/format";

const NAME = { "user-one": "text-user-one-text", "user-two": "text-user-two-text" };

// Quem ocultou as horas e quem não estudou têm a mesma tela, sem total: "0 min" diria que não estudou.
function PersonSection({ person }: { person: PersonDay }) {
  return (
    <section className="min-w-0 space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className={cn("min-w-0 wrap-anywhere text-body-strong", NAME[person.identity])}>
          {person.isMe ? `${person.name} (você)` : person.name}
        </h3>
        {person.entries.length > 0 && (
          <p className="shrink-0 whitespace-nowrap font-display text-heading tabular-nums">{formatDuration(person.totalMs)}</p>
        )}
      </div>
      {person.entries.length === 0 ? (
        <p className="text-ink-muted">Nada para mostrar neste dia.</p>
      ) : (
        <ul>
          {person.entries.map((entry) => (
            <li key={entry.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)]">
              <span className="pt-3.5 pr-3 text-right text-caption text-ink-muted tabular-nums">{entry.from}</span>
              <span
                className={cn(
                  "flex min-h-12 items-start justify-between gap-4 border-l-[0.375rem] py-3 pl-3",
                  subjectColor(entry.subjectColor).margin,
                )}
              >
                <span className="min-w-0 wrap-anywhere">{entry.subjectName}</span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{formatDuration(entry.activeMs)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TogetherDay({ day, today, people }: { day: string; today: string; people: PersonDay[] }) {
  const href = (target: string) => (target === today ? "/juntos" : `/juntos?dia=${target}`);
  return (
    <section aria-labelledby="together-day-title" className="space-y-5">
      <div className="space-y-1">
        <h2 id="together-day-title" className="font-display text-heading">
          {day === today ? "Tempo de hoje" : `Tempo de ${formatDateBr(day)}`}
        </h2>
        <nav aria-label="Outros dias" className="flex justify-between gap-4">
          <ButtonLink href={href(addDays(day, -1))} variant="secondary" keepScroll>
            Dia anterior
          </ButtonLink>
          {day < today && (
            <ButtonLink href={href(addDays(day, 1))} variant="secondary" keepScroll>
              Dia seguinte
            </ButtonLink>
          )}
        </nav>
      </div>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        {people.map((person) => (
          <PersonSection key={person.userId} person={person} />
        ))}
      </div>
    </section>
  );
}
