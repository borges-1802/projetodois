"use client";

import { startTransition, useEffect, useId, useOptimistic, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { markItem } from "@/app/planos/actions";
import { TOAST_SLOT } from "@/components/nav/app-nav";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { Notice } from "@/components/ui/notice";
import { MathText, RichText } from "@/components/ui/rich-text";
import { cn } from "@/lib/cn";
import { guard } from "@/lib/forms/guard";
import { danger, warning, type NoticeMessage } from "@/lib/forms/notice";
import { blockCount, blockStatus, progressOf, type Block, type Item, type Status } from "@/lib/plans/outline";
import { subjectColor } from "@/lib/subjects/colors";
import { useSafeRefresh } from "@/lib/use-safe-refresh";
import { LeaveGuard } from "./leave-guard";
import { NoteEditor, type Target } from "./note-editor";
import { blockNumber, itemNumber, lineClasses, Meta, NUMBER, OpenMark, priorityOf, ROW, SectionName, STATUS, SUB_NUMBER, timeOf } from "./outline-parts";
import { PlanProgress } from "./plan-progress";

const UNDO_FOR_MS = 8000;

// Um item que se marca: sub-bloco, ou bloco sem sub-blocos.
type Entry = Target & { item: Item; name: string; status: Status };
type Change = { entry: Entry; to: Status; undoOf?: string };
type Message =
  | { type: "undo"; entry: Entry; previous: Status; changedAt: string }
  | { type: "notice"; notice: NoticeMessage; retry?: Change };

const entryOf = (kind: Target["kind"], item: Item, number: string): Entry => ({
  kind,
  id: item.id ?? "",
  item,
  name: number ? `Item ${number}` : "Este item",
  status: item.status ?? "pending",
});

const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(", ");

function applyChange(blocks: Block[], { entry, to }: Change): Block[] {
  const set = <T extends Item>(item: T): T => (item.id === entry.id ? { ...item, status: to } : item);
  return blocks.map((block) => ({ ...set(block), subblocks: block.subblocks?.map(set) }));
}

export function StudyPlan({
  blocks,
  color,
  openItem,
  aside,
}: {
  blocks: Block[];
  color: string | null;
  // item que chega aberto, vindo da lista de anotações
  openItem?: string;
  aside: ReactNode;
}) {
  const refresh = useSafeRefresh();
  const [shown, show] = useOptimistic(blocks, applyChange);
  const [message, setMessage] = useState<Message | null>(null);
  const [asking, setAsking] = useState<Entry | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set(openItem ? [openItem] : []));
  const busy = useRef(new Set<string>());
  // Só na chegada: marcar um item não abre nem fecha blocos sozinho.
  const [startOpen] = useState(() =>
    blocks.map((block) => blocks.length === 1 || blockStatus(block) === "studying" || !!block.subblocks?.some((item) => item.id === openItem)),
  );

  useEffect(() => {
    if (openItem) document.getElementById(`item-${openItem}`)?.scrollIntoView({ block: "center" });
  }, [openItem]);

  const change = (next: Change) => {
    const { entry, to, undoOf } = next;
    // toque duplo: o segundo não vale enquanto o primeiro não termina
    if (busy.current.has(entry.id)) return;
    busy.current.add(entry.id);
    setMessage(null);
    startTransition(async () => {
      show(next);
      const result = await guard(
        () => markItem({ kind: entry.kind, id: entry.id, from: undoOf ? "done" : entry.status, to, changedAt: undoOf }),
        { status: "failed" as const },
      );
      busy.current.delete(entry.id);
      startTransition(() => {
        if (result.status === "ok") {
          setMessage(to === "done" ? { type: "undo", entry, previous: entry.status, changedAt: result.changedAt } : null);
        } else if (result.status === "changed") {
          setMessage({
            type: "notice",
            notice: warning(
              `${entry.name} mudou em outra tela`,
              `Por isso ${undoOf ? "o desfazer" : "a mudança"} não foi ${undoOf ? "aplicado" : "aplicada"}. A lista já mostra o estado atual.`,
            ),
          });
        } else {
          setMessage({
            type: "notice",
            notice: danger(`${entry.name} não foi marcado como ${STATUS[to].name}`, "Sem resposta do servidor. A lista mostra o que está salvo."),
            retry: next,
          });
          // a resposta pode ter se perdido depois de gravar
          refresh();
        }
      });
    });
  };

  // no toque duplo, o segundo não pede para desmarcar o que o primeiro ainda está concluindo
  const ask = (entry: Entry) => {
    if (!busy.current.has(entry.id)) setAsking(entry);
  };

  const toggle = (id: string) =>
    setOpened((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const line = subjectColor(color).margin;
  const row = (entry: Entry, number: string, big: boolean, meta: string, block: Block) => (
    <EntryRow
      entry={entry}
      number={number}
      big={big}
      meta={meta}
      line={line}
      open={opened.has(entry.id)}
      onToggle={() => toggle(entry.id)}
      onCheck={() => (entry.status === "done" ? ask(entry) : change({ entry, to: "done" }))}
      onStatus={() =>
        entry.status === "done" ? ask(entry) : change({ entry, to: entry.status === "studying" ? "pending" : "studying" })
      }
    >
      {big && <BlockTexts block={block} />}
    </EntryRow>
  );

  const progress = progressOf(shown);
  return (
    <>
      {progress && <PlanProgress progress={progress} color={color} />}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-16">
        <div className="min-w-0 space-y-6 empty:hidden lg:order-last">{aside}</div>
        <ol className="min-w-0">
          {shown.map((block, b) => {
            const support = block.counts_progress === false;
            const status = blockStatus(block);
            const items = block.subblocks ?? [];
            const number = blockNumber(block, b);
            const extra = joined(priorityOf(block), support && "fora da conta do progresso");
            return (
              <li key={block.id}>
                {block.section && block.section !== shown[b - 1]?.section && <SectionName>{block.section}</SectionName>}
                {items.length === 0 ? (
                  row(entryOf("block", block, number), number, true, joined(timeOf(block), extra), block)
                ) : (
                  <details className="group" open={startOpen[b]}>
                    <summary className={cn(ROW, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
                      <span aria-hidden className={cn(NUMBER, "pt-3 font-display text-title group-open:text-ink")}>
                        {number}
                      </span>
                      <span className={cn("flex min-w-0 gap-4 py-3 group-open:pb-6", lineClasses(status === "studying" ? "done" : status, line))}>
                        <span className="min-w-0 flex-1">
                          <span className="block font-display text-heading wrap-anywhere">
                            <MathText text={block.title} />
                          </span>
                          <Meta status={status}>{joined(blockCount(block), extra)}</Meta>
                        </span>
                        <OpenMark />
                      </span>
                    </summary>
                    {(block.materials || block.notes) && (
                      <div className={ROW}>
                        <span aria-hidden />
                        <div className={cn("space-y-5 pb-6", lineClasses("done", line))}>
                          <BlockTexts block={block} />
                        </div>
                      </div>
                    )}
                    <ol className="*:last:*:pb-6">
                      {items.map((item, i) => {
                        const code = itemNumber(item, support, b, i);
                        const meta = joined(timeOf(item), priorityOf(item), item.optional && "opcional");
                        return <li key={item.id}>{row(entryOf("subblock", item, code), code, false, meta, block)}</li>;
                      })}
                    </ol>
                  </details>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <p role="status" className="sr-only">
        {message?.type === "undo" && `${message.entry.name} concluído. Dá para desfazer por alguns segundos.`}
      </p>
      <Toast
        message={message}
        onClose={() => setMessage(null)}
        onUndo={(entry, previous, changedAt) => change({ entry: { ...entry, status: "done" }, to: previous, undoOf: changedAt })}
        onRetry={change}
      />
      <ConfirmSheet
        open={asking !== null}
        title={asking && <MathText text={`Voltar “${asking.item.title}” para A estudar?`} />}
        text="As datas de estudo do item serão apagadas. O tempo das sessões continua salvo."
        keep="Manter concluído"
        action="Voltar para A estudar"
        danger={false}
        onKeep={() => setAsking(null)}
        onAction={() => {
          if (asking) change({ entry: asking, to: "pending" });
          setAsking(null);
        }}
      />
      <LeaveGuard />
    </>
  );
}

function BlockTexts({ block }: { block: Block }) {
  return (
    <>
      {block.notes && <TextBlock title="Notas do bloco">{block.notes}</TextBlock>}
      {block.materials && <TextBlock title="Materiais">{block.materials}</TextBlock>}
    </>
  );
}

function TextBlock({ title, children }: { title: string; children: string }) {
  return (
    <div className="space-y-2">
      <h3 className="font-display text-heading">{title}</h3>
      <RichText text={children} />
    </div>
  );
}

function EntryRow({
  entry,
  number,
  big,
  meta,
  line,
  open,
  onToggle,
  onCheck,
  onStatus,
  children,
}: {
  entry: Entry;
  number: string;
  big: boolean;
  meta: string;
  line: string;
  open: boolean;
  onToggle: () => void;
  onCheck: () => void;
  onStatus: () => void;
  children?: ReactNode;
}) {
  const bodyId = useId();
  const { item, status } = entry;
  // a anotação continua montada depois de aberta, para fechar o item não interromper a gravação
  const [visited, setVisited] = useState(open);
  if (open && !visited) setVisited(true);

  return (
    <div id={`item-${entry.id}`} className={ROW}>
      <span aria-hidden className={cn(NUMBER, "pt-3 font-display text-title")}>
        {big && number}
      </span>
      <div className={cn("min-w-0", lineClasses(status, line, item.optional))}>
        <div className={cn("flex min-h-14 items-center", big ? "py-3" : "py-1.5")}>
          {!big && (
            <span aria-hidden className={cn(SUB_NUMBER, "self-start pt-2")}>
              {number}
            </span>
          )}
          <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle} className="group/item min-h-11 min-w-0 flex-1 text-left">
            <span
              className={cn(
                "block wrap-anywhere underline-offset-4 group-hover/item:underline",
                big ? "font-display text-heading" : status === "studying" && "font-semibold",
                status === "done" && "text-ink-muted",
              )}
            >
              <MathText text={item.title} />
            </span>
            <Meta status={status}>{meta}</Meta>
          </button>
          <label className="ml-2 grid size-11 shrink-0 cursor-pointer place-items-center">
            <Choice type="checkbox" checked={status === "done"} onChange={onCheck} aria-label={`Concluído: ${item.title}`} />
          </label>
        </div>
        <div id={bodyId} hidden={!open} className={cn("space-y-5 pt-4 pb-8", !big && "lg:pl-10")}>
          {visited && (
            <>
              {item.details && (
                <div className="text-body-lg">
                  <TextBlock title="O que fazer">{item.details}</TextBlock>
                </div>
              )}
              {children}
              <Button variant="secondary" onClick={onStatus}>
                {status === "pending" ? "Marcar como estudando" : "Voltar para A estudar"}
              </Button>
              <NoteEditor target={{ kind: entry.kind, id: entry.id }} note={item.note ?? null} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Acima das abas, sempre à vista: o plano é longo, e o item marcado pode estar longe do topo.
function Toast({
  message,
  onClose,
  onUndo,
  onRetry,
}: {
  message: Message | null;
  onClose: () => void;
  onUndo: (entry: Entry, previous: Status, changedAt: string) => void;
  onRetry: (change: Change) => void;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (message?.type !== "undo") return;
    const timer = window.setInterval(() => {
      // quem está com o foco no "Desfazer" ainda está decidindo
      if (!box.current?.contains(document.activeElement)) onClose();
    }, UNDO_FOR_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o aviso novo recomeça a contagem
  }, [message]);

  // só com aviso para mostrar: na chegada, as abas ainda podem não estar prontas para receber nada
  const slot = message && document.getElementById(TOAST_SLOT);
  if (!slot) return null;
  return createPortal(
    <div ref={box}>
      {message?.type === "undo" && (
        <div className="mx-4 mb-2 flex items-center justify-between gap-4 rounded-md bg-surface-inset py-2 pr-3 pl-4 lg:mx-0">
          <p className="min-w-0">{message.entry.name} concluído.</p>
          <Button variant="secondary" onClick={() => onUndo(message.entry, message.previous, message.changedAt)}>
            Desfazer
          </Button>
        </div>
      )}
      {message?.type === "notice" && (
        <div className="mx-4 mb-2 rounded-md bg-surface-page lg:mx-0">
        <Notice message={message.notice}>
          <div className="flex flex-wrap gap-x-7">
            {message.retry && (
              <Button variant="secondary" onClick={() => onRetry(message.retry!)}>
                Tentar de novo
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Fechar
            </Button>
          </div>
        </Notice>
        </div>
      )}
    </div>,
    slot,
  );
}
