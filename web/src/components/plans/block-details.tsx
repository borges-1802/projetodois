import type { ReactNode } from "react";
import { MathText, RichText } from "@/components/ui/rich-text";
import { cn } from "@/lib/cn";
import { blockCount, blockStatus, type Block } from "@/lib/plans/outline";
import { blockNumber, joined, lineClasses, Meta, NUMBER, OpenMark, priorityOf, ROW } from "./outline-parts";

// O que o plano da pessoa e o compartilhado têm em comum.

export function PlanLayout({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-16">
      <div className="min-w-0 space-y-6 empty:hidden lg:order-last">{aside}</div>
      <ol className="min-w-0">{children}</ol>
    </div>
  );
}

export function PlanNotes({ children }: { children: string }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
        <span className="font-display text-heading">Notas do plano</span>
        <OpenMark />
      </summary>
      <RichText text={children} />
    </details>
  );
}

export const blockExtra = (block: Block) => joined(priorityOf(block), block.counts_progress === false && "fora da conta do progresso");

// Bloco com itens: abre e fecha, com o material antes deles.
export function BlockDetails({ block, index, line, open, children }: { block: Block; index: number; line: string; open: boolean; children: ReactNode }) {
  const status = blockStatus(block);
  return (
    <details className="group" open={open}>
      <summary className={cn(ROW, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
        <span aria-hidden className={cn(NUMBER, "pt-3 font-display text-title group-open:text-ink")}>
          {blockNumber(block, index)}
        </span>
        <span className={cn("flex min-w-0 gap-4 py-3 group-open:pb-6", lineClasses(status === "studying" ? "done" : status, line))}>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-heading wrap-anywhere">
              <MathText text={block.title} />
            </span>
            <Meta status={status}>{joined(blockCount(block), blockExtra(block))}</Meta>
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
      <ol className="*:last:*:pb-6">{children}</ol>
    </details>
  );
}

export function BlockTexts({ block }: { block: Block }) {
  return (
    <>
      {block.notes && <TextBlock title="Notas do bloco">{block.notes}</TextBlock>}
      {block.materials && <TextBlock title="Onde estudar">{block.materials}</TextBlock>}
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
