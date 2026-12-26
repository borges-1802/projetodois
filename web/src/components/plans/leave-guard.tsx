"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { hasUnsaved } from "@/lib/unsaved";
import { discardNotes, flushNotes } from "./note-editor";

// Sair por um link com texto por salvar: tenta salvar e segue; se não der, pergunta. Fechar a aba é com o navegador
// (lib/unsaved), e o botão voltar não perde nada, porque o texto continua na memória.
export function LeaveGuard() {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    const intercept = (event: MouseEvent) => {
      if (!hasUnsaved() || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.origin !== location.origin || link.target) return;
      event.preventDefault();
      event.stopPropagation();
      const href = link.pathname + link.search;
      void flushNotes().then(() => (hasUnsaved() ? setTarget(href) : router.push(href)));
    };
    // antes do Link do Next, que navega no clique
    document.addEventListener("click", intercept, true);
    return () => document.removeEventListener("click", intercept, true);
  }, [router]);

  return (
    <ConfirmSheet
      open={target !== null}
      title="Sair sem salvar a anotação?"
      text="O que você escreveu desde o último “Salvo” será perdido."
      keep="Continuar aqui"
      action="Sair sem salvar"
      onKeep={() => setTarget(null)}
      onAction={() => {
        discardNotes();
        if (target) router.push(target);
      }}
    />
  );
}
