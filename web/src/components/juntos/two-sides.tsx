import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/cn";

import type { Identity } from "@/lib/juntos/identity";

// Quem está indisponível não carrega matéria nem tempo no tipo: a tela não tem o que mostrar, nem por engano.
// O motivo (ocultou, sem conexão ou outro) nunca chega até aqui: é o mesmo estado para qualquer causa (D14).
export type SideState =
  | { status: "unavailable" }
  | { status: "studying" | "paused" | "offline"; subject?: string; time?: string };

// action em texto é o botão de demonstração da página /design; na tela real vem o componente pronto.
export type ActiveSide = { person: Identity; name: string; photo?: string; isMe?: boolean; action?: ReactNode } & SideState;
export type PendingSide = { person: Identity; pending: true };
export type TogetherSide = ActiveSide | PendingSide;

const TONE = {
  "user-one": { bg: "bg-user-one-tint", name: "text-user-one-text" },
  "user-two": { bg: "bg-user-two-tint", name: "text-user-two-text" },
} as const;

function isPending(side: TogetherSide): side is PendingSide {
  return "pending" in side;
}

function Side({ side }: { side: TogetherSide }) {
  const tone = TONE[side.person];

  if (isPending(side)) {
    return (
      <div className={cn("flex min-h-72 flex-col justify-between gap-6 p-4", tone.bg)}>
        <p className="text-label text-ink-muted">Ainda não entrou</p>
        <p className="text-body text-ink-muted">Quando entrar, o status aparece aqui.</p>
        <span className="min-h-11" />
      </div>
    );
  }

  const live = side.status === "unavailable" ? null : side;

  return (
    <div className={cn("flex min-h-72 flex-col justify-between gap-6 p-4", tone.bg)}>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Avatar name={side.name} person={side.person} size="sm" src={side.photo} />
          <div className="min-w-0">
            <p className={cn("line-clamp-2 wrap-break-word text-label", tone.name)}>{side.name}</p>
            {side.isMe ? <p className="text-caption text-ink-muted">você</p> : null}
          </div>
        </div>
        <StatusPill status={side.status} onTint />
      </div>

      {/* o tempo encolhe junto com a coluna: em tela estreita "23:59" não cabe em 3,5rem */}
      <div className="@container">
        {live === null ? (
          <p className="text-body text-ink-muted">Status indisponível no momento.</p>
        ) : (
          <>
            {live.time ? <p className="text-timer-xl text-[min(3.5rem,34cqw)] whitespace-nowrap">{live.time}</p> : null}
            {live.subject ? <p className="mt-2 text-caption text-ink-muted">{live.subject}</p> : null}
          </>
        )}
      </div>

      {typeof side.action === "string" ? <Button variant="secondary">{side.action}</Button> : (side.action ?? <span className="min-h-11" />)}
    </div>
  );
}

// Posição fixa: user-one à esquerda e user-two à direita para as duas pessoas. A cor nunca é o único sinal:
// há sempre a inicial no avatar e o nome.
export function TwoSides({ left, right }: { left: TogetherSide; right: TogetherSide }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl">
      <Side side={left} />
      <Side side={right} />
    </div>
  );
}
