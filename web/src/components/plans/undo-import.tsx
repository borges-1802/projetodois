"use client";

import { useState, useTransition } from "react";
import { undoImport } from "@/app/planos/actions";
import { Button } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { Notice } from "@/components/ui/notice";
import { guard, NO_ANSWER } from "@/lib/forms/guard";
import type { NoticeMessage } from "@/lib/forms/notice";

export function UndoImport({ planId, subjectId }: { planId: string; subjectId: string }) {
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<NoticeMessage | null>(null);
  const [pending, startTransition] = useTransition();

  const undo = () =>
    startTransition(async () => {
      const result = await guard(() => undoImport(planId, subjectId), NO_ANSWER);
      startTransition(() => {
        setMessage(result);
        setAsking(false);
      });
    });

  return (
    <div className="space-y-3">
      {message && <Notice message={message} />}
      <Button variant="danger" onClick={() => setAsking(true)}>
        Desfazer importação
      </Button>
      <ConfirmSheet
        open={asking}
        title="Desfazer a importação?"
        text="O plano e todos os itens dele serão apagados. Para ter de volta, só importando de novo."
        keep="Manter o plano"
        action={pending ? "Desfazendo" : "Desfazer e apagar"}
        pending={pending}
        onKeep={() => setAsking(false)}
        onAction={undo}
      />
    </div>
  );
}
