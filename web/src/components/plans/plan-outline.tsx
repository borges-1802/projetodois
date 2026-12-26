import { cn } from "@/lib/cn";
import { MathText } from "@/components/ui/rich-text";
import { blockStatus, itemCount, type Block } from "@/lib/plans/outline";
import { subjectColor } from "@/lib/subjects/colors";
import { blockNumber, itemNumber, lineClasses, Meta, NUMBER, OpenMark, ROW, SectionName, SUB_NUMBER, timeOf } from "./outline-parts";

// O plano antes de importar, só para ler. Blocos fechados, cada um abre os seus itens. É <details>: funciona com teclado e leitor de tela sem JavaScript.
export function PlanOutline({ blocks, showStatus, color }: { blocks: Block[]; showStatus: boolean; color: string | null }) {
  const line = subjectColor(color).margin;
  return (
    <ol>
      {blocks.map((block, b) => {
        const support = block.counts_progress === false;
        const status = showStatus ? blockStatus(block) : "pending";
        const items = block.subblocks ?? [];
        const meta = [itemCount(block) ?? timeOf(block), support && "fora da conta do progresso"].filter(Boolean).join(", ");
        const heading = (
          <>
            <span aria-hidden className={cn(NUMBER, "pt-3 font-display text-title")}>
              {blockNumber(block, b)}
            </span>
            <span className={cn("flex min-w-0 gap-4 py-3 group-open:pb-6", lineClasses(status, line))}>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-heading wrap-anywhere"><MathText text={block.title} /></span>
                <Meta status={showStatus ? status : null}>{meta}</Meta>
              </span>
              {items.length > 0 && <OpenMark />}
            </span>
          </>
        );
        return (
          <li key={b}>
            {block.section && block.section !== blocks[b - 1]?.section && <SectionName>{block.section}</SectionName>}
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
                        <span aria-hidden />
                        <span className={cn("flex min-w-0 pt-2 pb-2.5", lineClasses(itemStatus, line, item.optional))}>
                          <span aria-hidden className={cn(SUB_NUMBER, "pt-0.5")}>
                            {itemNumber(item, support, b, i)}
                          </span>
                          <span className="min-w-0 flex-1 wrap-anywhere">
                            <MathText text={item.title} />
                            <Meta status={showStatus ? itemStatus : null}>{[timeOf(item), item.optional && "opcional"].filter(Boolean).join(", ")}</Meta>
                          </span>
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
