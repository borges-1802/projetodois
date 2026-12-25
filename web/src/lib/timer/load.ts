import "server-only";

import { loadMine, type SubjectRow } from "@/lib/subjects/load";
import { orderSemesters, todayIn } from "@/lib/subjects/format";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { focusTargetMs, pomodoroPhase, type Pomodoro } from "./pomodoro";
import { elapsedMs, toLocalInput } from "./time";

export type OpenSession = {
  id: string;
  subjectName: string;
  subjectColor: string;
  paused: boolean;
  elapsedMs: number;
  serverNow: string;
  // Para os avisos de sessão esquecida (#36).
  ageMs: number;
  pausedForMs: number;
  // Menor fim que pode ser informado, já no fuso da pessoa (formato do campo datetime-local).
  minEnd: string;
  // nulo = cronômetro livre
  pomodoro: (Pomodoro & { targetMs: number }) | null;
};

export type SubjectGroup = { id: string; name: string; subjects: SubjectRow[] };

export type PomodoroMinutes = { focus: number; rest: number };

export async function loadToday(): Promise<{
  session: OpenSession | null;
  groups: SubjectGroup[];
  minutes: PomodoroMinutes;
}> {
  const { supabase, userId, semesters, subjects, timezone } = await loadMine();

  const prefs = await supabase
    .from("profiles")
    .select("pomodoro_focus_min, pomodoro_break_min")
    .eq("user_id", userId)
    .maybeSingle();
  const minutes = { focus: prefs.data?.pomodoro_focus_min ?? 25, rest: prefs.data?.pomodoro_break_min ?? 5 };

  const open = await supabase
    .from("study_sessions")
    .select("id, subject_id, started_at, last_resumed_at, active_ms, paused_at, focus_ms, break_ms")
    .eq("user_id", userId)
    .is("ended_at", null)
    .maybeSingle();
  if (open.error) throw new Error("Não foi possível carregar o cronômetro.");

  let session: OpenSession | null = null;
  const row = open.data;
  if (row) {
    // Lido depois da sessão, para o "agora" nunca ficar antes do que está gravado.
    const clock = await supabase.rpc("study_clock");
    if (clock.error || typeof clock.data !== "string") throw new Error("Não foi possível carregar o cronômetro.");
    const subject = subjects.find((s) => s.id === row.subject_id);
    session = {
      id: row.id,
      subjectName: subject?.name ?? "Matéria",
      subjectColor: subject?.color ?? "",
      paused: row.paused_at !== null,
      elapsedMs: elapsedMs({ ...row, active_ms: Number(row.active_ms), focus_ms: Number(row.focus_ms) }, clock.data),
      pomodoro: row.focus_ms
        ? {
            focusMs: Number(row.focus_ms),
            breakMs: Number(row.break_ms),
            targetMs: focusTargetMs(Number(row.active_ms), Number(row.focus_ms)),
          }
        : null,
      serverNow: clock.data,
      ageMs: Date.parse(clock.data) - Date.parse(row.started_at),
      pausedForMs: row.paused_at === null ? 0 : Date.parse(clock.data) - Date.parse(row.paused_at),
      // Arredonda para o minuto seguinte: o minuto da retomada ficaria antes dela.
      minEnd: toLocalInput(Math.ceil(Date.parse(row.last_resumed_at) / 60_000) * 60_000, timezone),
    };
  }

  const groups = orderSemesters(semesters, todayIn(timezone), false)
    .map((semester) => ({
      id: semester.id,
      name: semester.name,
      subjects: subjects.filter((s) => s.semester_id === semester.id && s.archived_at === null),
    }))
    .filter((group) => group.subjects.length > 0);

  return { session, groups, minutes };
}

export type PomodoroWatch = {
  id: string;
  // identifica o intervalo que está correndo, para avisar e pedir a pausa uma vez só: muda ao retomar
  block: string;
  serverNow: string;
  paused: boolean;
  phase: "focus" | "break";
  remainingMs: number;
};

// O mínimo para o aviso em qualquer tela. O RLS só mostra sessão aberta à própria pessoa; sem login, sem
// pomodoro ou com erro, não há o que avisar (e a tela não pode cair por causa disso).
export async function loadPomodoroWatch(): Promise<PomodoroWatch | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("study_sessions")
    .select("id, last_resumed_at, active_ms, paused_at, focus_ms, break_ms")
    .is("ended_at", null)
    .not("focus_ms", "is", null)
    .maybeSingle();
  if (error || !row) return null;

  const clock = await supabase.rpc("study_clock");
  if (clock.error || typeof clock.data !== "string") return null;

  const activeMs = Number(row.active_ms);
  const focusMs = Number(row.focus_ms);
  const targetMs = focusTargetMs(activeMs, focusMs);
  const paused = row.paused_at !== null;
  const { phase, remainingMs } = pomodoroPhase({
    focusMs,
    breakMs: Number(row.break_ms),
    targetMs,
    paused,
    elapsedMs: elapsedMs({ ...row, active_ms: activeMs, focus_ms: focusMs }, clock.data),
    pausedForMs: row.paused_at === null ? 0 : Date.parse(clock.data) - Date.parse(row.paused_at),
  });
  return { id: row.id, block: `${row.id}:${row.last_resumed_at}`, serverNow: clock.data, paused, phase, remainingMs };
}
