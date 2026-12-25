import { z } from "zod";

export const startSchema = z.object({ subject_id: z.uuid(), pomodoro: z.enum(["1"]).nullable().default(null) });

export const blockEndSchema = z.uuid();

// Os mesmos limites do banco (profiles_pomodoro_*_check).
export const pomodoroSchema = z.object({
  focus: z.coerce.number().int().min(1).max(120),
  rest: z.coerce.number().int().min(1).max(60),
});

export const INVALID_POMODORO = "Use de 1 a 120 minutos de foco e de 1 a 60 de pausa.";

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

export const INVALID_END = "Escolha um horário entre a última retomada e agora.";

export const TIMER_ERROR = "Não foi possível concluir. Tente de novo.";

const RESULT_MESSAGES: Record<string, string> = {
  already_open: "Você já tem uma sessão em andamento.",
  subject_unavailable: "Essa matéria não está disponível para iniciar.",
  stale: "Essa sessão mudou em outro lugar. A tela foi atualizada.",
  confirm_required: "Esta sessão começou há mais de 12 h. Confirme o horário antes de encerrar.",
  invalid_end: INVALID_END,
  end_not_allowed: "Uma sessão pausada termina no horário da pausa.",
};

export function resultMessage(result: unknown): string | null {
  if (result === "ok") return null;
  return typeof result === "string" && Object.hasOwn(RESULT_MESSAGES, result) ? RESULT_MESSAGES[result] : TIMER_ERROR;
}
