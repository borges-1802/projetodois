import { z } from "zod";
import { danger } from "@/lib/forms/notice";

// UC07 (#25): as cinco categorias de ocultação, na ordem da tela. O banco guarda o que está oculto;
// a tela mostra o contrário (ligado = o outro vê). A coluna é a mesma de privacy_settings.

export const PRIVACY_ITEMS = [
  {
    column: "hide_hours",
    label: "Horas",
    effect: "Suas sessões de estudo e o tempo delas, inclusive as antigas.",
    ready: true,
  },
  {
    column: "hide_status",
    label: "Status",
    effect: "Se você está estudando ou em pausa. Oculto, aparece como indisponível, sem o motivo.",
    ready: true,
  },
  {
    column: "hide_performance",
    label: "Desempenho",
    effect: "Suas questões, acertos e simulados.",
    ready: false,
  },
  {
    column: "hide_mistakes",
    label: "Caderno de erros",
    effect: "Os erros que você registrar.",
    ready: false,
  },
  {
    column: "hide_plan_progress",
    label: "Progresso dos planos",
    effect: "O título dos planos e dos blocos, e quanto você concluiu. Oculto, some também o plano que você compartilhou.",
    ready: true,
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
