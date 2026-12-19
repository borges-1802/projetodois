import Link from "next/link";
import { cn } from "@/lib/cn";
import { subjectColor } from "@/lib/subjects/colors";
import { formatMinutes } from "@/lib/subjects/format";

// Linha da lista de matérias (padrão "Caderno" do design system): sem caixa, margem na cor da matéria.
// O progresso da meta entra com o cronômetro (#33 a #37): sem sessões não há o que somar, e a barra não finge.
export function SubjectRow({
  id,
  name,
  color,
  weeklyGoalMinutes,
  teacher,
  archived,
  doneMinutes,
}: {
  id: string;
  name: string;
  color: string;
  weeklyGoalMinutes: number | null;
  teacher: string | null;
  archived: boolean;
  doneMinutes?: number;
}) {
  const tone = subjectColor(color);
  const goal = weeklyGoalMinutes === null ? "Sem meta" : `Meta de ${formatMinutes(weeklyGoalMinutes)} na semana`;
  const detail = [teacher, goal, archived ? "Arquivada" : null].filter(Boolean).join(" · ");
  const percent =
    doneMinutes !== undefined && weeklyGoalMinutes ? Math.min(100, Math.round((doneMinutes / weeklyGoalMinutes) * 100)) : null;

  return (
    <li className={cn("border-b border-line border-l-4", tone.margin, archived && "opacity-70")}>
      <Link href={`/materias/${id}`} className="flex min-h-11 flex-col justify-center py-4 pl-4 hover:bg-surface-inset">
        <div className="flex items-baseline justify-between gap-4">
          <p className="line-clamp-2 font-display text-heading">{name}</p>
          {doneMinutes !== undefined && (
            <p className="shrink-0 whitespace-nowrap font-display text-title tabular-nums">{formatMinutes(doneMinutes)}</p>
          )}
        </div>
        <p className="text-caption text-ink-muted">{detail}</p>
        {percent !== null && (
          <div aria-hidden className="mt-3 h-0.5 bg-line">
            <div className={cn("h-full", tone.fill, PERCENT[Math.min(10, Math.round(percent / 10))])} />
          </div>
        )}
      </Link>
    </li>
  );
}

// Larguras fixas (de 10 em 10%): classes estáticas, sem style inline.
const PERCENT = [
  "w-0",
  "w-[10%]",
  "w-[20%]",
  "w-[30%]",
  "w-[40%]",
  "w-[50%]",
  "w-[60%]",
  "w-[70%]",
  "w-[80%]",
  "w-[90%]",
  "w-full",
];
