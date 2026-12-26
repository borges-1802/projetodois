import { formatMinutes } from "@/lib/subjects/format";

// O que a tela precisa para desenhar um plano. Serve ao plano conferido (ainda não salvo) e ao que veio do banco.

export type Status = "pending" | "studying" | "done";

export type Item = {
  code?: string | null;
  title: string;
  estimated_minutes?: number | null;
  optional?: boolean;
  status?: Status;
};

export type Block = Omit<Item, "optional"> & { section?: string | null; counts_progress?: boolean; subblocks?: Item[] };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// bloco sem sub-blocos é ele mesmo um item
export const itemsOf = (block: Block): Item[] => (block.subblocks?.length ? block.subblocks : [block]);

export const sizeOf = (blocks: Block[]) =>
  `${count(blocks.length, "bloco", "blocos")} e ${count(blocks.flatMap(itemsOf).length, "item", "itens")}`;

export const itemCount = (block: Block) => (block.subblocks?.length ? count(block.subblocks.length, "item", "itens") : null);

// O tempo dos itens vale mais que o do bloco, que só entra quando nenhum item tem tempo.
export function plannedTime(blocks: Block[]): string {
  let total = 0;
  let missing = 0;
  for (const block of blocks) {
    const items = itemsOf(block);
    const timed = items.filter((item) => item.estimated_minutes);
    if (timed.length === 0 && block.estimated_minutes) {
      total += block.estimated_minutes;
      continue;
    }
    total += timed.reduce((sum, item) => sum + (item.estimated_minutes ?? 0), 0);
    missing += items.length - timed.length;
  }
  if (total === 0) return "Sem tempo previsto";
  return `Previsto: ${formatMinutes(total)}${missing ? ` (${count(missing, "item", "itens")} sem tempo)` : ""}`;
}

// "3 itens concluídos e 1 em estudo", ou nulo quando nada está marcado.
export function progressText(blocks: Block[]): string | null {
  const items = blocks.flatMap(itemsOf);
  const done = items.filter((item) => item.status === "done").length;
  const studying = items.filter((item) => item.status === "studying").length;
  return [done && count(done, "item concluído", "itens concluídos"), studying && `${studying} em estudo`].filter(Boolean).join(" e ") || null;
}

// A mesma regra do banco: opcional só conta quando o bloco não tem nenhum obrigatório.
export function blockStatus(block: Block): Status {
  if (!block.subblocks?.length) return block.status ?? "pending";
  const required = block.subblocks.filter((item) => !item.optional);
  if ((required.length ? required : block.subblocks).every((item) => item.status === "done")) return "done";
  return block.subblocks.some((item) => item.status && item.status !== "pending") ? "studying" : "pending";
}
