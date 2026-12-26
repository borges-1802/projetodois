import { cn } from "@/lib/cn";
import type { Item, Status } from "@/lib/plans/outline";
import { formatMinutes } from "@/lib/subjects/format";

// O desenho comum do plano conferido (antes de importar) e do plano em estudo.

export const STATUS: Record<Status, { name: string; tag: string }> = {
  pending: { name: "A estudar", tag: "bg-surface-inset text-ink-muted" },
  studying: { name: "Estudando", tag: "bg-primary text-on-primary" },
  done: { name: "Concluído", tag: "bg-success-tint text-success-text" },
};

export const ROW = "grid grid-cols-[3rem_minmax(0,1fr)]";
export const NUMBER = "pr-3 text-right text-ink-muted tabular-nums";

// Sub-bloco: número e texto começam embaixo do título do bloco, um recuo para dentro da linha.
export const SUB_NUMBER = "w-10 shrink-0 text-caption text-ink-muted tabular-nums";

// A linha da margem: cor da matéria no que já começou, mais grossa no que está em estudo, tracejada no opcional.
export function lineClasses(status: Status, color: string, optional = false) {
  if (status === "studying") return cn("border-l-[0.375rem] pl-3", color);
  if (status === "done") return cn("border-l-2 pl-4", color);
  return cn("border-l-2 border-l-line-strong pl-4", optional && "border-dashed");
}

export function Meta({ status, children }: { status: Status | null; children: string }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-muted">
      {status && <span className={cn("rounded-xs px-2 py-px font-semibold whitespace-nowrap", STATUS[status].tag)}>{STATUS[status].name}</span>}
      {children}
    </span>
  );
}

export const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(", ");

export const timeOf = (item: Item) => (item.estimated_minutes ? formatMinutes(item.estimated_minutes) : "sem tempo previsto");

const PRIORITY = { max: "prioridade máxima", high: "prioridade alta", normal: null };
export const priorityOf = (item: Item) => (item.priority ? PRIORITY[item.priority] : null);

// código do plano quando cabe na margem; senão, a posição
export const numberOf = (code: string | null | undefined, fallback: string) => (code && code.length <= 5 ? code : fallback);
export const blockNumber = (block: { code?: string | null; counts_progress?: boolean }, index: number) =>
  numberOf(block.code, block.counts_progress === false ? "+" : String(index + 1));
export const itemNumber = (item: Item, support: boolean, block: number, index: number) =>
  numberOf(item.code, support ? "" : `${block + 1}.${index + 1}`);

export function SectionName({ children }: { children: string }) {
  return <p className="pt-5 pb-1 pl-12 text-label text-ink-muted wrap-anywhere">{children}</p>;
}

// "item": dentro de um bloco que também abre, responde só ao próprio <details> (group/item).
export function OpenMark({ item = false }: { item?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("text-title leading-none text-ink-muted before:content-['+']", item ? "group-open/item:before:content-['−']" : "group-open:before:content-['−']")}
    />
  );
}
