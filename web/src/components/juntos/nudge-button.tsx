"use client";

import { useState, useTransition } from "react";
import { sendNudge, type NudgeResult } from "@/app/juntos/actions";
import { Button } from "@/components/ui/button";

export function NudgeButton({ to }: { to: string }) {
  const [result, setResult] = useState<NudgeResult | null>(null);
  const [pending, startTransition] = useTransition();

  const nudge = () =>
    startTransition(async () => {
      try {
        setResult(await sendNudge(to));
      } catch {
        setResult({ ok: false, text: "Sem conexão. Tente de novo." });
      }
    });

  return (
    <div className="space-y-2">
      <Button variant="secondary" fullWidth disabled={pending} onClick={nudge}>
        Dar um toque
      </Button>
      {/* a região fica sempre na página, para o leitor de tela anunciar quando o texto chega */}
      <p role="status" className={result?.ok === false ? "text-caption text-danger-text" : "text-caption text-ink-muted"}>
        {pending ? "Enviando…" : result?.text}
      </p>
    </div>
  );
}
