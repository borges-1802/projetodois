"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/lib/subjects/load";
import { resultMessage, startSchema, TIMER_ERROR, transitionSchema } from "@/lib/timer/schema";

export type TimerState = { message: string } | null;

// Recarrega a tela sempre, também quando nada mudou: é o que sincroniza uma aba desatualizada.
function finish(data: unknown, failed: boolean): TimerState {
  refresh();
  const message = failed ? TIMER_ERROR : resultMessage(data);
  return message ? { message } : null;
}

export async function startSession(_previous: TimerState, formData: FormData): Promise<TimerState> {
  const parsed = startSchema.safeParse({ subject_id: formData.get("subject_id") });
  if (!parsed.success) return { message: "Escolha uma matéria." };

  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc("start_study_session", { p_subject_id: parsed.data.subject_id });
  return finish(data, error !== null);
}

export async function changeSession(_previous: TimerState, formData: FormData): Promise<TimerState> {
  const parsed = transitionSchema.safeParse({
    session_id: formData.get("session_id"),
    operation: formData.get("operation"),
  });
  if (!parsed.success) return { message: TIMER_ERROR };

  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc(`${parsed.data.operation}_study_session`, {
    p_session_id: parsed.data.session_id,
  });
  return finish(data, error !== null);
}
