import { z } from "zod";
import { SAVE_FAILED, warning, type NoticeMessage } from "@/lib/forms/notice";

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

export const HISTORY_ERROR = SAVE_FAILED;
export const INVALID_TIME = warning("Confira os horários", "O fim vem depois do início, até agora.");
export const TOO_LONG = warning("A sessão passa de 24 h", "Confira o início e o fim.");

const MESSAGES: Record<string, NoticeMessage> = {
  stale: warning("A sessão mudou em outro lugar", "Volte e abra de novo."),
  subject_unavailable: warning("Esta matéria não está disponível", "Escolha outra."),
  invalid_time: INVALID_TIME,
  invalid_pause: warning("Confira a pausa", "Ela precisa ser menor que a sessão."),
  overlap: warning("Este horário já tem uma sessão", "Ajuste o início ou o fim."),
};

export function historyMessage(result: unknown): NoticeMessage | null {
  if (result === "ok") return null;
  return typeof result === "string" && Object.hasOwn(MESSAGES, result) ? MESSAGES[result] : HISTORY_ERROR;
}
