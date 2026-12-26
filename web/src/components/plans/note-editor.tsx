"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { saveNote } from "@/app/planos/actions";
import { Button } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { Notice } from "@/components/ui/notice";
import { MathText, RichText } from "@/components/ui/rich-text";
import { danger, warning } from "@/lib/forms/notice";
import { hasMath } from "@/lib/math/latex";
import { NOTE_MAX } from "@/lib/plans/note";
import { NoteSaver, type NoteState } from "@/lib/plans/note-saver";
import type { Note } from "@/lib/plans/outline";

export type Target = { kind: "block" | "subblock"; id: string };

// Uma por item, viva enquanto o app estiver aberto: fechar o item ou voltar uma tela não perde o que falta salvar.
const savers = new Map<string, NoteSaver>();

function saverOf({ kind, id }: Target, note: Note | null): NoteSaver {
  // no servidor o módulo é de todos: nada fica guardado
  const create = () => new NoteSaver(note, (body, version) => saveNote({ kind, id, body, version }));
  if (typeof window === "undefined") return create();
  let saver = savers.get(id);
  if (!saver) savers.set(id, (saver = create()));
  return saver;
}

export const flushNotes = () => Promise.all([...savers.values()].map((saver) => saver.flush()));
export const discardNotes = () => savers.forEach((saver) => saver.discard());

const STATUS: Record<NoteState["phase"], string> = {
  idle: "",
  typing: "Salvando",
  saving: "Salvando",
  saved: "Salvo",
  failed: "Não salvo",
  unavailable: "Não salvo",
  conflict: "Não salvo",
};

export function NoteEditor({ target, note }: { target: Target; note: Note | null }) {
  const id = useId();
  const [saver] = useState(() => saverOf(target, note));
  const { text, phase, other } = useSyncExternalStore(saver.subscribe, saver.getState, saver.getState);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  useEffect(() => saver.receive(note), [saver, note]);
  // no celular, bloquear a tela ou trocar de aplicativo pode encerrar a página
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === "hidden") void saver.flush();
    };
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [saver]);

  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setCopied("yes"),
      () => setCopied("no"),
    );
  const copyButton = (
    <Button variant="secondary" onClick={copy}>
      {copied === "yes" ? "Copiado" : copied === "no" ? "Não copiou: selecione o texto" : "Copiar texto"}
    </Button>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="font-display text-heading">
          Sua anotação
        </label>
        <span role="status" className="text-caption text-ink-muted">
          {STATUS[phase]}
        </span>
      </div>
      <textarea
        id={id}
        rows={3}
        maxLength={NOTE_MAX}
        value={text}
        placeholder="Dúvida, dificuldade ou resumo"
        onChange={(event) => {
          setCopied(null);
          saver.type(event.target.value);
        }}
        onBlur={() => void saver.flush()}
        className="block field-sizing-content min-h-24 w-full resize-y border-b-2 border-dotted border-line-strong bg-surface/60 p-3 text-ink placeholder:text-ink-muted focus:border-solid focus:border-focus"
      />
      {hasMath(text) && (
        <div className="space-y-1">
          <p className="text-caption text-ink-muted">Como aparece</p>
          <RichText text={text} />
        </div>
      )}

      {phase === "failed" && (
        <Notice message={danger("Não salvo: sem resposta do servidor", "O texto continua nesta tela. Não feche antes de salvar ou copiar.")}>
          <div className="flex flex-wrap gap-x-7">
            <Button variant="secondary" onClick={() => void saver.flush()}>
              Tentar de novo
            </Button>
            {copyButton}
          </div>
        </Notice>
      )}
      {phase === "unavailable" && (
        <Notice message={danger("Não salvo: este item não existe mais", "Copie o texto antes de sair.")}>{copyButton}</Notice>
      )}
      {phase === "conflict" && (
        <Notice message={warning("Esta anotação mudou em outra tela", "As duas versões estão aqui. Nada foi apagado.")}>
          <p className="max-h-60 overflow-y-auto pt-2 text-caption whitespace-pre-line wrap-anywhere">
            <span className="font-semibold">Na outra tela: </span>
            {other ? <MathText text={other.body} /> : "foi apagada."}
          </p>
          <div className="flex flex-wrap gap-x-7">
            <Button variant="secondary" onClick={() => void saver.keepMine()}>
              Ficar com a minha
            </Button>
            <Button variant="secondary" onClick={saver.takeOther}>
              {other ? "Usar a outra" : "Apagar aqui também"}
            </Button>
          </div>
        </Notice>
      )}

      <div className="flex items-center justify-between gap-4">
        <p className="text-caption text-ink-muted">Só você lê, mesmo com o plano compartilhado.</p>
        {text !== "" && phase !== "conflict" && (
          <span className="shrink-0">
            <Button variant="danger" onClick={() => setDeleting(true)}>
              Apagar
            </Button>
          </span>
        )}
      </div>
      <ConfirmSheet
        open={deleting}
        title="Apagar esta anotação?"
        text="Ela é apagada de vez e não dá para recuperar."
        keep="Manter anotação"
        action="Apagar anotação"
        onKeep={() => setDeleting(false)}
        onAction={() => {
          setDeleting(false);
          void saver.remove();
        }}
      />
    </div>
  );
}
