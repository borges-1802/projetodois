"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

// Confirmação: folha embaixo no celular, janela no computador. O botão cheio é sempre o que não perde nada.
export function ConfirmSheet({
  open,
  title,
  text,
  keep,
  action,
  danger = true,
  pending = false,
  onKeep,
  onAction,
}: {
  open: boolean;
  title: ReactNode;
  text: string;
  keep: string;
  action: string;
  danger?: boolean;
  pending?: boolean;
  onKeep: () => void;
  onAction: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onKeep();
      }}
      className="mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-lg bg-surface-inset px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-ink backdrop:bg-surface-page/80 sm:my-auto sm:max-w-md sm:rounded-lg"
    >
      <div className="space-y-3.5">
        <h2 id={titleId} className="wrap-anywhere font-display text-heading">
          {title}
        </h2>
        <p className="text-ink-muted">{text}</p>
        <Button size="lg" fullWidth disabled={pending} onClick={onKeep}>
          {keep}
        </Button>
        <div className="flex justify-center">
          <Button variant={danger ? "danger" : "secondary"} disabled={pending} onClick={onAction}>
            {action}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
