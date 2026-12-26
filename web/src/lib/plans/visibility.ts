import { z } from "zod";

// O que a outra pessoa vê de um plano. Um valor só, para "oculto" e "compartilhado" nunca valerem juntos.
export const visibilitySchema = z.enum(["nothing", "progress", "all"]);
export type Visibility = z.infer<typeof visibilitySchema>;

type Columns = { is_hidden: boolean; share_content: boolean };

export const COLUMNS: Record<Visibility, Columns> = {
  nothing: { is_hidden: true, share_content: false },
  progress: { is_hidden: false, share_content: false },
  all: { is_hidden: false, share_content: true },
};

// A mesma regra do banco: ocultar vence compartilhar.
export const visibilityOf = (plan: Columns): Visibility => (plan.is_hidden ? "nothing" : plan.share_content ? "all" : "progress");

export const VISIBILITY_TEXT: Record<Visibility, string> = { nothing: "nada", progress: "só o progresso", all: "o plano inteiro" };

export const seesText = (name: string, shown: Visibility) =>
  shown === "nothing" ? `${name} não vê este plano.` : `${name} vê ${VISIBILITY_TEXT[shown]}.`;
