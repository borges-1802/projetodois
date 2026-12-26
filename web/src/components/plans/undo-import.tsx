"use client";

import { useId, useRef, useState, useTransition } from "react";
import { undoImport } from "@/app/planos/actions";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { guard, NO_ANSWER } from "@/lib/forms/guard";
import type { NoticeMessage } from "@/lib/forms/notice";

export function UndoImport({ planId, subjectId }: { planId: string; subjectId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [message, setMessage] = useState<NoticeMessage | null>(null);
  const [pending, startTransition] = useTransition();
  // aviso amarelo: a pessoa já começou o plano, e tentar de novo não muda isso
  const refused = message?.tone === "warning";

  const undo = () =>
    startTransition(async () => {
      const result = await guard(() => undoImport(planId, subjectId), NO_ANSWER);
      startTransition(() => setMessage(result));
      dialog.current?.close();
    });

  return (
    <div className="space-y-3">
      {message && <Notice message={message} />}
      {!refused && (
        <Button variant="danger" onClick={() => dialog.current?.showModal()}>
          Desfazer importação
        </Button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onCancel={(event) => pending && event.preventDefault()}
        className="mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-lg bg-surface-inset px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-ink backdrop:bg-surface-page/80 sm:my-auto sm:max-w-md sm:rounded-lg"
      >
        <div className="space-y-3.5">
          <h2 id={titleId} className="font-display text-heading">
            Desfazer a importação?
          </h2>
          <p className="text-ink-muted">O plano e todos os itens dele serão apagados. Para ter de volta, só importando de novo.</p>
          <Button size="lg" fullWidth disabled={pending} onClick={() => dialog.current?.close()}>
            Manter o plano
          </Button>
          <div className="flex justify-center">
            <Button variant="danger" disabled={pending} onClick={undo}>
              {pending ? "Desfazendo" : "Desfazer e apagar"}
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
