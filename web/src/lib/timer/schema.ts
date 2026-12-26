import { z } from "zod";
import { ACTION_FAILED, success, warning, type NoticeMessage } from "@/lib/forms/notice";

export const startSchema = z.object({ subject_id: z.uuid(), pomodoro: z.enum(["1"]).nullable().default(null) });

export const blockEndSchema = z.uuid();

// Os mesmos limites do banco (profiles_pomodoro_*_check).
export const pomodoroSchema = z.object({
  focus: z.coerce.number().int().min(1).max(120),
  rest: z.coerce.number().int().min(1).max(60),
});

export const INVALID_POMODORO = warning("Confira os minutos", "Foco de 1 a 120 e pausa de 1 a 60.");
export const POMODORO_SAVED = success("Tempos salvos", "Valem a partir da próxima sessão.");

export const transitionSchema = z.object({
  session_id: z.uuid(),
  operation: z.enum(["pause", "resume", "stop"]),
  // Só para encerrar: fim informado (hora local) e confirmação das sessões com mais de 12 h.
  end_local: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    .nullable()
    .default(null),
  confirmed: z.enum(["1"]).nullable().default(null),
});

export const INVALID_END = warning("Confira o horário", "Use entre a última retomada e agora.");

export const TIMER_ERROR = ACTION_FAILED;
export const NO_SUBJECT = warning("Falta a matéria", "Escolha uma para começar.");

const RESULT_MESSAGES: Record<string, NoticeMessage> = {
  already_open: warning("Você já tem uma sessão aberta", "A tela foi atualizada."),
  subject_unavailable: warning("Esta matéria não está disponível", "Escolha outra para começar."),
  stale: warning("A sessão tinha mudado", "A tela foi atualizada."),
  confirm_required: warning("Sessão aberta há mais de 12 h", "Confirme o horário para encerrar."),
  invalid_end: INVALID_END,
  end_not_allowed: warning("A sessão está pausada", "Ela termina no horário da pausa."),
};

export function resultMessage(result: unknown): NoticeMessage | null {
  if (result === "ok") return null;
  return typeof result === "string" && Object.hasOwn(RESULT_MESSAGES, result) ? RESULT_MESSAGES[result] : TIMER_ERROR;
}
