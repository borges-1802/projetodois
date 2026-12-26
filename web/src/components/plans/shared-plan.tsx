import { MathText, RichText } from "@/components/ui/rich-text";
import { cn } from "@/lib/cn";
import { blockStatus, progressOf, type Block, type Item } from "@/lib/plans/outline";
import { subjectColor } from "@/lib/subjects/colors";
import { BlockDetails, blockExtra, BlockTexts, PlanLayout, PlanNotes } from "./block-details";
import { blockNumber, itemNumber, joined, lineClasses, Meta, NUMBER, OpenMark, priorityOf, ROW, SectionName, SUB_NUMBER, timeOf } from "./outline-parts";
import { PlanProgress } from "./plan-progress";

// UC11: o plano da outra pessoa, só para ler. Sem marcar, sem anotação e sem JavaScript: abre e fecha com <details>.
export function SharedPlan({ blocks, notes, color }: { blocks: Block[]; notes: string | null; color: string | null }) {
  const line = subjectColor(color).margin;
  const progress = progressOf(blocks);
  return (
    <>
      {progress && <PlanProgress progress={progress} color={color} />}
      <PlanLayout aside={notes && <PlanNotes>{notes}</PlanNotes>}>
        {blocks.map((block, b) => {
          const items = block.subblocks ?? [];
          return (
            <li key={block.id}>
              {block.section && block.section !== blocks[b - 1]?.section && <SectionName>{block.section}</SectionName>}
              {items.length === 0 ? (
                <ReadRow item={block} number={blockNumber(block, b)} meta={joined(timeOf(block), blockExtra(block))} line={line} block={block} />
              ) : (
                <BlockDetails block={block} index={b} line={line} open={blocks.length === 1 || blockStatus(block) === "studying"}>
                  {items.map((item, i) => (
                    <li key={item.id}>
                      <ReadRow
                        item={item}
                        number={itemNumber(item, block.counts_progress === false, b, i)}
                        meta={joined(timeOf(item), priorityOf(item), item.optional && "opcional")}
                        line={line}
                      />
                    </li>
                  ))}
                </BlockDetails>
              )}
            </li>
          );
        })}
      </PlanLayout>
    </>
  );
}

// "block" só no bloco sem itens, que mostra os textos dele. Sem texto nenhum, a linha não abre.
function ReadRow({ item, number, meta, line, block }: { item: Item; number: string; meta: string; line: string; block?: Block }) {
  const status = item.status ?? "pending";
  const opens = !!(item.details || block?.materials || block?.notes);
  const head = (
    <span className={cn("flex min-h-11 min-w-0", block ? "py-3" : "py-1.5")}>
      {!block && (
        <span aria-hidden className={cn(SUB_NUMBER, "pt-0.5")}>
          {number}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={cn("block wrap-anywhere", block ? "font-display text-heading" : status === "studying" && "font-semibold", status === "done" && "text-ink-muted")}>
          <MathText text={item.title} />
        </span>
        <Meta status={status}>{meta}</Meta>
      </span>
      {opens && (
        <span className="ml-3">
          <OpenMark item />
        </span>
      )}
    </span>
  );
  return (
    <div className={ROW}>
      <span aria-hidden className={cn(NUMBER, "pt-3 font-display text-title")}>
        {block && number}
      </span>
      <div className={cn("min-w-0", lineClasses(status, line, item.optional))}>
        {opens ? (
          <details className="group/item">
            <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">{head}</summary>
            <div className={cn("space-y-5 pt-3 pb-8", !block && "lg:pl-10")}>
              {item.details && (
                <div className="text-body-lg">
                  <RichText text={item.details} />
                </div>
              )}
              {block && <BlockTexts block={block} />}
            </div>
          </details>
        ) : (
          head
        )}
      </div>
    </div>
  );
}
