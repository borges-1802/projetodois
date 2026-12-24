import { z } from "zod";

export const startSchema = z.object({ subject_id: z.uuid() });

export const transitionSchema = z.object({
  session_id: z.uuid(),
  operation: z.enum(["pause", "resume", "stop"]),
});

export const TIMER_ERROR = "Não foi possível concluir. Tente de novo.";

const RESULT_MESSAGES: Record<string, string> = {
  already_open: "Você já tem uma sessão em andamento.",
  subject_unavailable: "Essa matéria não está disponível para iniciar.",
  stale: "Essa sessão mudou em outro lugar. A tela foi atualizada.",
};

export function resultMessage(result: unknown): string | null {
  if (result === "ok") return null;
  return typeof result === "string" && Object.hasOwn(RESULT_MESSAGES, result) ? RESULT_MESSAGES[result] : TIMER_ERROR;
}
