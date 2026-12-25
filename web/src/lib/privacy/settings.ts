import { z } from "zod";
import { danger } from "@/lib/forms/notice";

// UC07 (#25): as cinco categorias de ocultação, na ordem da tela. A coluna é a mesma de privacy_settings.

export const PRIVACY_ITEMS = [
  {
    column: "hide_hours",
    label: "Ocultar horas",
    effect: "Com isto ligado, o outro não vê suas sessões de estudo nem o tempo delas, inclusive as antigas.",
    ready: true,
  },
  {
    column: "hide_status",
    label: "Ocultar status",
    effect: "Com isto ligado, o outro vê seu status como indisponível, sem saber o motivo.",
    ready: true,
  },
  {
    column: "hide_performance",
    label: "Ocultar desempenho",
    effect: "Com isto ligado, o outro não vê suas questões, acertos e simulados.",
    ready: false,
  },
  {
    column: "hide_mistakes",
    label: "Ocultar caderno de erros",
    effect: "Com isto ligado, o outro não vê os erros que você registrar.",
    ready: false,
  },
  {
    column: "hide_plan_progress",
    label: "Ocultar progresso dos planos",
    effect: "Com isto ligado, o outro não vê o que você concluiu nos planos de estudo.",
    ready: false,
  },
] as const;

export type PrivacyColumn = (typeof PRIVACY_ITEMS)[number]["column"];
export type PrivacySettings = Record<PrivacyColumn, boolean>;

export const PRIVACY_COLUMNS = PRIVACY_ITEMS.map((item) => item.column);

export const privacyChangeSchema = z.object({
  column: z.enum(PRIVACY_COLUMNS),
  hidden: z.boolean(),
});

export const PRIVACY_ERROR = danger("Não foi possível salvar", "A escolha anterior continua valendo.");

export const PRIVACY_NO_ANSWER = danger("Sem resposta do servidor", "Recarregue para ver o que está valendo.");
