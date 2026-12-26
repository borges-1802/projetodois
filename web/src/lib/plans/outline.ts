import { formatMinutes } from "@/lib/subjects/format";

// O que a tela precisa para desenhar um plano. Serve ao plano conferido (ainda não salvo) e ao que veio do banco.

export type Status = "pending" | "studying" | "done";

export type Note = { body: string; version: string };

export type Item = {
  id?: string;
  code?: string | null;
  title: string;
  details?: string | null;
  priority?: "max" | "high" | "normal" | null;
  estimated_minutes?: number | null;
  optional?: boolean;
  status?: Status;
  note?: Note | null;
};

export type Block = Omit<Item, "optional" | "details"> & {
  section?: string | null;
  materials?: string | null;
  notes?: string | null;
  counts_progress?: boolean;
  subblocks?: Item[];
};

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
function counted(block: Block): Item[] {
  const items = itemsOf(block);
  const required = items.filter((item) => !item.optional);
  return required.length ? required : items;
}

export function blockStatus(block: Block): Status {
  if (!block.subblocks?.length) return block.status ?? "pending";
  if (counted(block).every((item) => item.status === "done")) return "done";
  return block.subblocks.some((item) => item.status && item.status !== "pending") ? "studying" : "pending";
}

const doneIn = (items: Item[]) => items.filter((item) => item.status === "done").length;

// "4 de 10 itens, 1 opcional". Sem itens, nulo.
export function blockCount(block: Block): string | null {
  if (!block.subblocks?.length) return null;
  const items = counted(block);
  const extra = block.subblocks.length - items.length;
  return [`${doneIn(items)} de ${count(items.length, "item", "itens")}`, extra && count(extra, "opcional", "opcionais")].filter(Boolean).join(", ");
}

export type Progress = { done: number; total: number; blocks: { done: number; total: number }[]; summary: string };

// O avanço do plano, como plan_progress() no banco: sem os opcionais e sem os blocos de apoio. Nulo = nada para contar.
export function progressOf(plan: Block[]): Progress | null {
  const main = plan.filter((block) => block.counts_progress !== false);
  if (main.length === 0) return null;
  return summaryOf(main.map((block) => ({ status: blockStatus(block), done: doneIn(counted(block)), total: counted(block).length })));
}

export function summaryOf(blocks: { status: Status; done: number; total: number }[]): Progress {
  const [done, studying, pending] = (["done", "studying", "pending"] as const).map((status) => blocks.filter((block) => block.status === status).length);
  const parts = [
    done && count(done, "bloco concluído", "blocos concluídos"),
    studying && (done ? `${studying} em estudo` : `${count(studying, "bloco", "blocos")} em estudo`),
    pending && (done || studying ? `${pending} pela frente` : `${count(pending, "bloco", "blocos")} pela frente`),
  ].filter(Boolean);
  return {
    done: blocks.reduce((sum, block) => sum + block.done, 0),
    total: blocks.reduce((sum, block) => sum + block.total, 0),
    blocks: blocks.map(({ done, total }) => ({ done, total })),
    summary: `${parts.join(", ").replace(/, ([^,]*)$/, " e $1")}.`,
  };
}
