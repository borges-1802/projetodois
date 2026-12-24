import { z } from "zod";

const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Informe data e hora.");

export const editSchema = z.object({
  id: z.uuid(),
  subject_id: z.uuid("Escolha a matéria."),
  start_local: localDateTime,
  end_local: localDateTime,
  pause_minutes: z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, "Use um número inteiro de minutos.")
    .transform(Number),
});

export const archiveSchema = z.object({ id: z.uuid(), archived: z.enum(["0", "1"]) });

export const HISTORY_ERROR = "Não foi possível salvar. Tente de novo.";
export const INVALID_TIME = "Confira os horários: o fim vem depois do início, não pode ser no futuro e a sessão tem até 24 h.";

const MESSAGES: Record<string, string> = {
  stale: "Essa sessão mudou em outro lugar. Volte e abra de novo.",
  subject_unavailable: "Essa matéria não está disponível.",
  invalid_time: INVALID_TIME,
  invalid_pause: "A pausa precisa ser menor que a duração da sessão.",
  overlap: "Esse horário cruza com outra sessão sua.",
};

export function historyMessage(result: unknown): string | null {
  if (result === "ok") return null;
  return typeof result === "string" && Object.hasOwn(MESSAGES, result) ? MESSAGES[result] : HISTORY_ERROR;
}
