"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/lib/subjects/load";
import {
  blockEndSchema,
  INVALID_END,
  INVALID_POMODORO,
  pomodoroSchema,
  resultMessage,
  startSchema,
  TIMER_ERROR,
  transitionSchema,
} from "@/lib/timer/schema";
import { focusTargetMs } from "@/lib/timer/pomodoro";
import { elapsedMs, fromLocalInput } from "@/lib/timer/time";

export type TimerState = { message: string } | null;

// Recarrega a tela sempre, também quando nada mudou: é o que sincroniza uma aba desatualizada.
function finish(data: unknown, failed: boolean): TimerState {
  refresh();
  const message = failed ? TIMER_ERROR : resultMessage(data);
  return message ? { message } : null;
}

export async function startSession(_previous: TimerState, formData: FormData): Promise<TimerState> {
  const parsed = startSchema.safeParse({ subject_id: formData.get("subject_id"), pomodoro: formData.get("pomodoro") });
  if (!parsed.success) return { message: "Escolha uma matéria." };

  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc("start_study_session", {
    p_subject_id: parsed.data.subject_id,
    p_pomodoro: parsed.data.pomodoro === "1",
  });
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

export async function endFocusBlock(sessionId: string): Promise<void> {
  const parsed = blockEndSchema.safeParse(sessionId);
  if (!parsed.success) return;
  const { supabase, userId } = await requireSession();
  // A tela pode estar desatualizada (retomado em outro aparelho): só pausa se o bloco acabou mesmo.
  const [{ data: row }, clock] = await Promise.all([
    supabase
      .from("study_sessions")
      .select("last_resumed_at, active_ms, paused_at, focus_ms")
      .eq("id", parsed.data)
      .eq("user_id", userId)
      .is("ended_at", null)
      .maybeSingle(),
    supabase.rpc("study_clock"),
  ]);
  if (row?.focus_ms && !row.paused_at && typeof clock.data === "string") {
    const activeMs = Number(row.active_ms);
    const focusMs = Number(row.focus_ms);
    if (elapsedMs({ ...row, active_ms: activeMs, focus_ms: focusMs }, clock.data) >= focusTargetMs(activeMs, focusMs)) {
      const { error } = await supabase.rpc("pause_study_session", { p_session_id: parsed.data });
      if (error) console.error("pomodoro: a pausa automática falhou", error.code);
    }
  }
  refresh();
}

export async function savePomodoro(_previous: TimerState, formData: FormData): Promise<TimerState> {
  const parsed = pomodoroSchema.safeParse({ focus: formData.get("focus"), rest: formData.get("rest") });
  if (!parsed.success) return { message: INVALID_POMODORO };

  const { supabase, userId } = await requireSession();
  const { error } = await supabase
    .from("profiles")
    .update({ pomodoro_focus_min: parsed.data.focus, pomodoro_break_min: parsed.data.rest })
    .eq("user_id", userId);
  refresh();
  return error ? { message: TIMER_ERROR } : null;
}
