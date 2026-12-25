"use client";

import { useState, useTransition } from "react";
import { clearMute, setMute } from "@/app/notificacoes/actions";
import { Button } from "@/components/ui/button";
import type { MuteOption } from "@/lib/nudges/mute";

const OPTIONS: [MuteOption, string][] = [
  ["hour", "Por 1 hora"],
  ["tomorrow", "Até amanhã, às 8h"],
  ["forever", "Até eu desligar"],
];

// UC06 (#55). muted: "até 14:30", ou null quando os toques estão chegando.
export function MuteForm({ muted }: { muted: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<string | null>) =>
    startTransition(async () => {
      try {
        setError(await action());
      } catch {
        setError("Sem conexão. Tente de novo.");
      }
    });

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-md bg-danger-tint px-4 py-3 text-body text-danger-text">
          {error}
        </p>
      )}
      {muted ? (
        <>
          <p role="status" className="text-body text-ink">
            Silenciados {muted}.
          </p>
          <Button variant="secondary" fullWidth disabled={pending} onClick={() => run(clearMute)}>
            Voltar a receber
          </Button>
        </>
      ) : (
        OPTIONS.map(([option, label]) => (
          <Button key={option} variant="secondary" fullWidth disabled={pending} onClick={() => run(() => setMute(option))}>
            {label}
          </Button>
        ))
      )}
    </div>
  );
}
