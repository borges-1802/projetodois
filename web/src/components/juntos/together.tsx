import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import type { Identity } from "@/lib/juntos/identity";

// Quem está indisponível não carrega matéria nem tempo no tipo: a tela não tem o que mostrar, nem por engano.
// O motivo (ocultou, sem conexão ou outro) nunca chega até aqui: é o mesmo estado para qualquer causa (D14).
export type SideState =
  | { status: "unavailable" }
  | { status: "studying" | "paused" | "offline"; subject?: string; time?: string };

export type ActiveSide = { person: Identity; name: string; photo?: string; isMe?: boolean; action?: ReactNode } & SideState;
export type PendingSide = { person: Identity; pending: true };
export type TogetherSide = ActiveSide | PendingSide;

const TONE = {
  "user-one": { bg: "bg-user-one-tint", fill: "fill-user-one-tint", stroke: "stroke-user-one", name: "text-user-one-text" },
  "user-two": { bg: "bg-user-two-tint", fill: "fill-user-two-tint", stroke: "stroke-user-two", name: "text-user-two-text" },
} as const;

const LABEL = { studying: "Estudando", paused: "Em pausa", offline: "Offline" } as const;
const UNAVAILABLE = "Status indisponível no momento.";

function present(side: TogetherSide): side is ActiveSide & { status: "studying" | "paused" | "offline" } {
  return !("pending" in side) && side.status !== "unavailable";
}

const isStudying = (side: TogetherSide) => present(side) && side.status === "studying";
const actionOf = (side: TogetherSide) => ("pending" in side ? null : side.action);

function Who({ side }: { side: ActiveSide }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5">
      <Avatar name={side.name} person={side.person} size="sm" src={side.photo} />
      <h2 className={cn("line-clamp-2 wrap-anywhere text-label", TONE[side.person].name)}>{side.isMe ? `${side.name} (você)` : side.name}</h2>
    </div>
  );
}

// O tamanho acompanha a largura do lado: com horas e segundos ("10:42:05") o texto quase dobra.
function Time({ time, paused, large = false }: { time: string; paused: boolean; large?: boolean }) {
  const size = large
    ? time.length > 7 ? "text-[min(3.5rem,24cqw)]" : time.length > 5 ? "text-[min(3.5rem,28cqw)]" : "text-[min(3.5rem,34cqw)]"
    : time.length > 7 ? "text-[min(2rem,24cqw)]" : time.length > 5 ? "text-[min(2rem,28cqw)]" : "text-[2rem]";
  return (
    <div className="@container">
      <p className={cn(large ? "text-timer-xl" : "text-timer", size, "whitespace-nowrap", paused && "text-ink-muted")}>{time}</p>
    </div>
  );
}

function PendingText() {
  return (
    <>
      <p className="text-label">Ainda não entrou</p>
      <p className="text-caption text-ink-muted">Quando entrar, o status aparece aqui.</p>
    </>
  );
}

function CircleText({ side }: { side: TogetherSide }) {
  if ("pending" in side) return <PendingText />;
  if (!present(side)) {
    return (
      <>
        <Who side={side} />
        <p className="text-caption text-ink-muted">{UNAVAILABLE}</p>
      </>
    );
  }
  return (
    <>
      <Who side={side} />
      {side.time && <Time time={side.time} paused={side.status === "paused"} />}
      <p className="text-caption">{LABEL[side.status]}</p>
      {side.subject && <p className="line-clamp-2 px-2.5 wrap-anywhere text-caption text-ink-muted">{side.subject}</p>}
    </>
  );
}

function Circle({ side, cx }: { side: TogetherSide; cx: number }) {
  const tone = TONE[side.person];
  return present(side) ? (
    <circle cx={cx} cy="106" r="104" strokeWidth="2" className={cn(tone.fill, tone.stroke)} />
  ) : (
    <circle cx={cx} cy="106" r="104" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" className="fill-none stroke-line-strong" />
  );
}

type Sides = { left: TogetherSide; right: TogetherSide };

// Posição fixa: user-one à esquerda e user-two à direita para as duas pessoas. A cor nunca é o único sinal:
// há sempre a inicial (ou a foto) e o nome. O encontro só acende quando os dois estão estudando.
export function TogetherCircles({ left, right }: Sides) {
  const both = isStudying(left) && isStudying(right);
  return (
    <div className="space-y-4">
      <div className="relative">
        <svg aria-hidden viewBox="0 0 360 212" className="w-full">
          <Circle side={left} cx={107} />
          <Circle side={right} cx={253} />
          {both && <path className="fill-primary" d="M180 31.9a104 104 0 0 1 0 148.2a104 104 0 0 1 0-148.2z" />}
        </svg>
        <div className="absolute inset-0 grid grid-cols-2 items-center text-center">
          <div className="space-y-0.5 pr-[18%] pl-[13%]">
            <CircleText side={left} />
          </div>
          <div className="space-y-0.5 pr-[13%] pl-[18%]">
            <CircleText side={right} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-6">
        <p className="py-2.5 text-ink-muted">{both ? "Vocês dois estão estudando agora." : ""}</p>
        <div className="ml-auto">{actionOf(left) ?? actionOf(right)}</div>
      </div>
    </div>
  );
}

function BookText({ side }: { side: TogetherSide }) {
  if ("pending" in side) {
    return (
      <div className="row-span-3 self-center">
        <PendingText />
      </div>
    );
  }
  if (!present(side)) {
    return (
      <>
        <Who side={side} />
        <p className="row-span-2 self-center text-ink-muted">{UNAVAILABLE}</p>
      </>
    );
  }
  return (
    <>
      <Who side={side} />
      <div className="self-center">{side.time && <Time large time={side.time} paused={side.status === "paused"} />}</div>
      <div className="text-caption">
        <p>{LABEL[side.status]}</p>
        {side.subject && <p className="line-clamp-2 wrap-anywhere text-ink-muted">{side.subject}</p>}
      </div>
    </>
  );
}

// Duas páginas de um livro. As linhas da grade são as mesmas nos dois lados, para tudo ficar alinhado.
export function TogetherBook({ left, right }: Sides) {
  return (
    <div className="grid min-h-72 grid-flow-col grid-cols-2 grid-rows-[auto_1fr_auto_auto] gap-x-1 text-center">
      {[left, right].map((side, index) => (
        <div
          key={side.person}
          className={cn(
            "row-span-4 grid grid-rows-subgrid gap-y-3 px-3 pt-5 pb-3",
            TONE[side.person].bg,
            index === 0 ? "rounded-l-md" : "rounded-r-md",
          )}
        >
          <BookText side={side} />
          <div className="min-h-11">{actionOf(side)}</div>
        </div>
      ))}
    </div>
  );
}
