"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/lib/subjects/load";
import { INVALID_END, resultMessage, startSchema, TIMER_ERROR, transitionSchema } from "@/lib/timer/schema";
import { fromLocalInput } from "@/lib/timer/time";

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
    end_local: formData.get("end_local"),
    confirmed: formData.get("confirmed"),
  });
  if (!parsed.success) return { message: TIMER_ERROR };

  const { supabase, userId } = await requireSession();
  const { operation, session_id, end_local, confirmed } = parsed.data;
  if (operation !== "stop") {
    const { data, error } = await supabase.rpc(`${operation}_study_session`, { p_session_id: session_id });
    return finish(data, error !== null);
  }

  let end: string | null = null;
  if (end_local !== null) {
    // A hora digitada vale no fuso do perfil da pessoa.
    const profile = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
    const instant = fromLocalInput(end_local, profile.data?.timezone ?? "America/Sao_Paulo");
    if (!instant) return { message: INVALID_END };
    end = instant.toISOString();
  }
  const { data, error } = await supabase.rpc("stop_study_session", {
    p_session_id: session_id,
    p_end: end,
    p_confirmed: confirmed === "1",
  });
  return finish(data, error !== null);
}
