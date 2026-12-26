import { cn } from "@/lib/cn";
import { blockStatus, itemCount, type Block, type Item, type Status } from "@/lib/plans/outline";
import { formatMinutes } from "@/lib/subjects/format";
import { subjectColor } from "@/lib/subjects/colors";

const STATUS: Record<Status, { name: string; tag: string }> = {
  pending: { name: "A estudar", tag: "bg-surface-inset text-ink-muted" },
  studying: { name: "Estudando", tag: "bg-primary text-on-primary" },
  done: { name: "Concluído", tag: "bg-success-tint text-success-text" },
};

const ROW = "grid grid-cols-[3rem_minmax(0,1fr)]";
const NUMBER = "pr-3 text-right text-ink-muted tabular-nums";

// A linha da margem: cor da matéria no que já começou, mais grossa no que está em estudo, tracejada no opcional.
function lineClasses(status: Status, color: string, optional = false) {
  if (status === "studying") return cn("border-l-[0.375rem] pl-3", color);
  if (status === "done") return cn("border-l-2 pl-4", color);
  return cn("border-l-2 border-l-line-strong pl-4", optional && "border-dashed");
}

function Meta({ status, children }: { status: Status | null; children: string }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-muted">
      {status && <span className={cn("rounded-xs px-2 py-px font-semibold whitespace-nowrap", STATUS[status].tag)}>{STATUS[status].name}</span>}
      {children}
    </span>
  );
}

const timeOf = (item: Item) => (item.estimated_minutes ? formatMinutes(item.estimated_minutes) : "sem tempo previsto");

// código do plano quando cabe na margem; senão, a posição
const numberOf = (code: string | null | undefined, fallback: string) => (code && code.length <= 5 ? code : fallback);

// Blocos fechados, cada um abre os seus itens. É <details>: funciona com teclado e leitor de tela sem JavaScript.
export function PlanOutline({ blocks, showStatus, color }: { blocks: Block[]; showStatus: boolean; color: string | null }) {
  const line = subjectColor(color).margin;
  return (
    <ol>
      {blocks.map((block, b) => {
        const support = block.counts_progress === false;
        const status = showStatus ? blockStatus(block) : "pending";
        const items = block.subblocks ?? [];
        const meta = [itemCount(block) ?? timeOf(block), support && "fora da conta do progresso"].filter(Boolean).join(", ");
        const number = numberOf(block.code, support ? "+" : String(b + 1));
        const heading = (
          <>
            <span aria-hidden className={cn(NUMBER, "pt-3 font-display text-title")}>
              {number}
            </span>
            <span className={cn("flex min-w-0 gap-4 py-3 group-open:pb-6", lineClasses(status, line))}>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-heading wrap-anywhere">{block.title}</span>
                <Meta status={showStatus ? status : null}>{meta}</Meta>
              </span>
              {items.length > 0 && (
                <span aria-hidden className="text-title leading-none text-ink-muted before:content-['+'] group-open:before:content-['−']" />
              )}
            </span>
          </>
        );
        return (
          <li key={b}>
            {block.section && block.section !== blocks[b - 1]?.section && (
              <p className="pt-5 pb-1 pl-12 text-label text-ink-muted wrap-anywhere">{block.section}</p>
            )}
            {items.length === 0 ? (
              <div className={ROW}>{heading}</div>
            ) : (
              <details className="group">
                <summary className={cn(ROW, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>{heading}</summary>
                <ol>
                  {items.map((item, i) => {
                    const itemStatus = showStatus ? (item.status ?? "pending") : "pending";
                    return (
                      <li key={i} className={cn(ROW, "last:*:pb-6")}>
                        <span aria-hidden className={cn(NUMBER, "pt-2.5 text-caption")}>
                          {numberOf(item.code, support ? "" : `${b + 1}.${i + 1}`)}
                        </span>
                        <span className={cn("min-w-0 pt-2 pb-2.5 wrap-anywhere", lineClasses(itemStatus, line, item.optional))}>
                          {item.title}
                          <Meta status={showStatus ? itemStatus : null}>{[timeOf(item), item.optional && "opcional"].filter(Boolean).join(", ")}</Meta>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}
