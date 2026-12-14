import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { StatusPill, type Status } from "@/components/ui/status-pill";


type Subject = "sky" | "teal" | "emerald" | "amber" | "coral";

const MARGIN: Record<Subject, string> = {
  sky: "border-l-subject-sky",
  teal: "border-l-subject-teal",
  emerald: "border-l-subject-emerald",
  amber: "border-l-subject-amber",
  coral: "border-l-subject-coral",
};
const FILL: Record<Subject, string> = {
  sky: "bg-subject-sky",
  teal: "bg-subject-teal",
  emerald: "bg-subject-emerald",
  amber: "bg-subject-amber",
  coral: "bg-subject-coral",
};
const STRIP: Record<Subject, string> = FILL;

function NotebookRow({ name, detail, done, bar, subject }: { name: string; detail: string; done: string; bar: string; subject: Subject }) {
  return (
    <li className={`border-b border-line border-l-4 py-4 pl-4 ${MARGIN[subject]}`}>
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <p className="line-clamp-2 font-display text-heading">{name}</p>
          <p className="text-caption text-ink-muted">{detail}</p>
        </div>
        <p className="shrink-0 whitespace-nowrap font-display text-title tabular-nums">{done}</p>
      </div>
      <div aria-hidden className="mt-3 h-0.5 bg-line">
        <div className={`h-full ${bar} ${FILL[subject]}`} />
      </div>
    </li>
  );
}

export function NotebookPrototype() {
  return (
    <ul>
      <NotebookRow name="Álgebra linear" detail="Meta de 6 h na semana" done="3 h 40" bar="w-3/5" subject="sky" />
      <NotebookRow name="Algoritmos em grafos" detail="Meta de 4 h na semana" done="4 h 10" bar="w-full" subject="teal" />
      <NotebookRow name="Estatística" detail="Meta de 5 h na semana" done="1 h 05" bar="w-1/5" subject="amber" />
      <NotebookRow name="Segurança da informação" detail="Sem meta" done="0 h 50" bar="w-0" subject="coral" />
    </ul>
  );
}

const SIDE = {
  "user-one": { bg: "bg-user-one-tint", name: "text-user-one-text" },
  "user-two": { bg: "bg-user-two-tint", name: "text-user-two-text" },
} as const;

function Side({
  person,
  name,
  status,
  subject,
  time,
  action,
}: {
  person: "user-one" | "user-two";
  name: string;
  status: Status;
  subject?: string;
  time?: string;
  action?: string;
}) {
  return (
    <div className={`flex min-h-72 flex-col justify-between gap-6 p-4 ${SIDE[person].bg}`}>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Avatar name={name} person={person} size="sm" />
          <p className={`truncate text-label ${SIDE[person].name}`}>{name}</p>
        </div>
        <StatusPill status={status} onTint />
      </div>

      <div>
        {time ? (
          <>
            <p className="text-timer-xl whitespace-nowrap">{time}</p>
            <p className="mt-2 text-caption text-ink-muted">{subject}</p>
          </>
        ) : (
          <p className="text-body text-ink-muted">Status indisponível no momento.</p>
        )}
      </div>

      {action ? <Button variant="secondary">{action}</Button> : <span className="min-h-11" />}
    </div>
  );
}

export function TwoSidesPrototype({ otherHidden = false }: { otherHidden?: boolean }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl">
      <Side person="user-one" name="Borges" status="studying" subject="Álgebra linear" time="25:14" />
      {otherHidden ? (
        <Side person="user-two" name="Emilly" status="unavailable" action="Dar um toque" />
      ) : (
        <Side person="user-two" name="Emilly" status="paused" subject="Estatística" time="12:40" action="Dar um toque" />
      )}
    </div>
  );
}

export function IndexCardPrototype({ subject = "teal" }: { subject?: Subject }) {
  return (
    <article className="overflow-hidden rounded-xs border border-line bg-surface">
      <div aria-hidden className={`h-1.5 ${STRIP[subject]}`} />
      <div className="space-y-5 p-5">
        <div>
          <p className="text-caption text-ink-muted">Estudando agora</p>
          <p className="font-display text-title-lg">Algoritmos em grafos</p>
        </div>
        <p className="text-timer-xl">00:25:14</p>
        <div className="flex gap-3">
          <Button>Pausar</Button>
          <Button variant="secondary">Encerrar</Button>
        </div>
      </div>
    </article>
  );
}
