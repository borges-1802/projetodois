import Link from "next/link";
import { cn } from "@/lib/cn";
import { subjectColor } from "@/lib/subjects/colors";

// Uma sessão encerrada: quando na margem, linha na cor da matéria, tempo à direita. Tocar abre a edição.
export function SessionRow({
  id,
  when,
  color,
  title,
  detail,
  duration,
  faded,
}: {
  id: string;
  when: string;
  color: string;
  title: string;
  detail?: string;
  duration: string;
  faded?: boolean;
}) {
  return (
    <li className={cn(faded && "opacity-70")}>
      <Link href={`/hoje/sessao/${id}`} className="group grid grid-cols-[3.5rem_minmax(0,1fr)]">
        <span className="pt-3.5 pr-3 text-right text-caption text-ink-muted tabular-nums">{when}</span>
        <span className={cn("flex min-h-12 items-start justify-between gap-4 border-l-[0.375rem] py-3 pl-3", subjectColor(color).margin)}>
          <span className="min-w-0">
            <span className="block wrap-anywhere underline-offset-4 group-hover:underline">{title}</span>
            {detail && <span className="block text-caption text-ink-muted">{detail}</span>}
          </span>
          <span className="shrink-0 whitespace-nowrap tabular-nums">{duration}</span>
        </span>
      </Link>
    </li>
  );
}
