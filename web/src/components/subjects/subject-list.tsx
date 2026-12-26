import Link from "next/link";
import { cn } from "@/lib/cn";
import { subjectColor } from "@/lib/subjects/colors";
import { formatMinutes } from "@/lib/subjects/format";
import type { SubjectRow } from "@/lib/subjects/load";

// A meta aparece sem o tempo estudado: a soma da semana ainda não é carregada aqui.
function goalOf(subject: SubjectRow) {
  return subject.weekly_goal_minutes === null ? null : formatMinutes(subject.weekly_goal_minutes);
}

function detailOf(subject: SubjectRow) {
  return [subject.teacher, subject.archived_at && "arquivada"].filter(Boolean).join(", ");
}

// Nas duas vistas a matéria é um subtópico do semestre: nome menor que o título dele, recuado e em linhas próximas.
export function SubjectMargin({ subjects }: { subjects: SubjectRow[] }) {
  return (
    <ul>
      {subjects.map((subject, index) => {
        const goal = goalOf(subject);
        const detail = detailOf(subject);
        return (
          <li key={subject.id} className={cn(subject.archived_at && "opacity-70")}>
            <Link href={`/materias/${subject.id}`} className="group grid grid-cols-[5rem_minmax(0,1fr)]">
              <span className="pt-2 pr-3 text-right text-caption text-ink-muted">
                {goal ? (
                  <>
                    <span className="block whitespace-nowrap text-ink tabular-nums">{goal}</span>
                    <span className="whitespace-nowrap">na semana</span>
                  </>
                ) : (
                  "sem meta"
                )}
              </span>
              <span className={cn("border-l-[0.375rem]", subjectColor(subject.color).margin)}>
                <span className={cn("ml-3 flex min-h-12 flex-col justify-center py-2", index > 0 && "border-t border-line")}>
                  <span className="line-clamp-2 wrap-anywhere font-display text-body-strong underline-offset-4 group-hover:underline">{subject.name}</span>
                  {detail && <span className="text-caption text-ink-muted">{detail}</span>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function SubjectIndex({ subjects }: { subjects: SubjectRow[] }) {
  return (
    <ul className="pl-5">
      {subjects.map((subject) => {
        const goal = goalOf(subject);
        const detail = detailOf(subject);
        return (
          <li key={subject.id} className={cn(subject.archived_at && "opacity-70")}>
            <Link href={`/materias/${subject.id}`} className="flex min-h-11 flex-col justify-center py-1.5">
              <span className="flex items-baseline gap-2 font-display text-body-strong">
                <span className={cn("marker min-w-0 wrap-anywhere", subjectColor(subject.color).mark)}>{subject.name}</span>
                <span aria-hidden className="min-w-5 flex-1 border-b-2 border-dotted border-line-strong" />
                <span className="shrink-0 whitespace-nowrap font-sans text-caption font-normal text-ink-muted">
                  {goal ? (
                    <>
                      <span className="text-ink tabular-nums">{goal}</span> na semana
                    </>
                  ) : (
                    "sem meta"
                  )}
                </span>
              </span>
              {detail && <span className="text-caption text-ink-muted">{detail}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
