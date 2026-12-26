"use client";

import { useState, useTransition } from "react";
import { clearMute, setMute } from "@/app/notificacoes/actions";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { guard, NO_ANSWER } from "@/lib/forms/guard";
import type { NoticeMessage } from "@/lib/forms/notice";
import type { MuteOption } from "@/lib/nudges/mute";

const OPTIONS: [MuteOption, string][] = [
  ["hour", "Por 1 hora"],
  ["tomorrow", "Até amanhã, às 8h"],
  ["forever", "Até eu desligar"],
];

// UC06 (#55). muted: "até 14:30", ou null quando os toques estão chegando.
export function MuteForm({ muted }: { muted: string | null }) {
  const [error, setError] = useState<NoticeMessage | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<NoticeMessage | null>) =>
    startTransition(async () => {
      setError(await guard(action, NO_ANSWER));
    });

  return (
    <div className="flex flex-col items-start gap-1">
      {error && <Notice message={error} />}
      {muted ? (
        <>
          <p role="status" className="text-body text-ink">
            Silenciados {muted}.
          </p>
          <Button variant="secondary" disabled={pending} onClick={() => run(clearMute)}>
            Voltar a receber
          </Button>
        </>
      ) : (
        OPTIONS.map(([option, label]) => (
          <Button key={option} variant="secondary" disabled={pending} onClick={() => run(() => setMute(option))}>
            {label}
          </Button>
        ))
      )}
    </div>
  );
}
