"use client";

import { startTransition, useOptimistic, useState, useTransition } from "react";
import { setPlanVisibility } from "@/app/planos/actions";
import { ButtonLink } from "@/components/ui/button-link";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { Notice } from "@/components/ui/notice";
import { Switch } from "@/components/ui/switch";
import { guard } from "@/lib/forms/guard";
import { warning, type NoticeMessage } from "@/lib/forms/notice";
import type { Viewer } from "@/lib/plans/load-visibility";
import { VISIBILITY_TEXT, type Visibility } from "@/lib/plans/visibility";
import { PRIVACY_NO_ANSWER } from "@/lib/privacy/settings";
import { OpenMark } from "./outline-parts";

const WORDS = { on: "Visível", off: "Oculto" };
const HIDDEN_BY_PRIVACY = "Você ocultou o progresso de todos os planos";

// UC11: o que a outra pessoa vê deste plano. Esconder vale na hora; mostrar o conteúdo pede confirmação.
export function PlanVisibility({ planId, saved, viewer }: { planId: string; saved: Visibility; viewer: Viewer }) {
  const { name, hiddenByPrivacy } = viewer;
  const [pending, startSaving] = useTransition();
  const [chosen, show] = useOptimistic(saved);
  const [error, setError] = useState<NoticeMessage | null>(null);
  const [asking, setAsking] = useState(false);
  // a Privacidade vale para todos os planos e vence a escolha deste
  const shown = hiddenByPrivacy ? "nothing" : chosen;

  const change = (next: Visibility) => {
    setAsking(false);
    setError(null);
    startSaving(async () => {
      show(next);
      const result = await guard(() => setPlanVisibility(planId, next), PRIVACY_NO_ANSWER);
      startTransition(() => setError(result));
    });
  };

  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 font-display text-heading wrap-anywhere">O que {name} vê</span>
        <span className="ml-auto flex items-center gap-3">
          <span className="text-ink-muted">{VISIBILITY_TEXT[shown]}</span>
          <OpenMark />
        </span>
      </summary>
      <div className="space-y-3 pt-2">
        {hiddenByPrivacy && (
          <Notice message={warning(HIDDEN_BY_PRIVACY, `Enquanto valer, ${name} não vê nada deste. Depois, volta a valer o que você escolheu aqui.`)}>
            <ButtonLink href="/privacidade" variant="secondary">
              Mudar em Privacidade
            </ButtonLink>
          </Notice>
        )}
        {error && <Notice message={error} />}
        <ul>
          <li className="border-b border-line py-2">
            <Switch
              label="Progresso"
              description="Título do plano e dos blocos, e quantos itens você concluiu"
              checked={shown !== "nothing"}
              words={WORDS}
              disabled={pending || hiddenByPrivacy}
              onCheckedChange={(on) => change(on ? "progress" : "nothing")}
            />
          </li>
          <li className="border-b border-line py-2">
            <Switch
              label="Conteúdo"
              description="Itens, instruções, onde estudar e notas do plano"
              checked={shown === "all"}
              words={WORDS}
              disabled={pending || shown === "nothing"}
              onCheckedChange={(on) => (on ? setAsking(true) : change("progress"))}
            />
          </li>
        </ul>
        <p className="text-caption text-ink-muted">Suas anotações nunca aparecem, nem o item que você estudou em cada sessão.</p>
      </div>
      <ConfirmSheet
        open={asking}
        title={`Mostrar o plano inteiro para ${name}?`}
        text="Vão junto os itens, as instruções, onde estudar e as notas do plano e dos blocos. Suas anotações continuam só suas."
        keep="Manter só o progresso"
        action="Mostrar o plano inteiro"
        danger={false}
        onKeep={() => setAsking(false)}
        onAction={() => change("all")}
      />
    </details>
  );
}
