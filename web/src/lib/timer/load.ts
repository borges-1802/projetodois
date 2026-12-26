import "server-only";

import { loadMine, requireSession, type SubjectRow } from "@/lib/subjects/load";
import { orderSemesters, todayIn } from "@/lib/subjects/format";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { focusTargetMs, pomodoroPhase, type Pomodoro } from "./pomodoro";
import { studiedOn } from "@/lib/history/time";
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

// a última matéria estudada que ainda pode ser escolhida
export type LastStudied = { subjectId: string; when: string };

export async function loadPomodoroMinutes(): Promise<PomodoroMinutes> {
  const { supabase, userId } = await requireSession();
  const { data } = await supabase
    .from("profiles")
    .select("pomodoro_focus_min, pomodoro_break_min")
    .eq("user_id", userId)
    .maybeSingle();
  return { focus: data?.pomodoro_focus_min ?? 25, rest: data?.pomodoro_break_min ?? 5 };
}

export async function loadToday(): Promise<{
  session: OpenSession | null;
  groups: SubjectGroup[];
  minutes: PomodoroMinutes;
  last: LastStudied | null;
}> {
  const { supabase, userId, semesters, subjects, timezone } = await loadMine();

  const minutes = await loadPomodoroMinutes();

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

  return { session, groups, minutes, last: session ? null : await lastStudied(groups) };
}

// Só uma sugestão: se esta leitura falhar, a tela oferece a primeira matéria.
async function lastStudied(groups: SubjectGroup[]): Promise<LastStudied | null> {
  const ids = groups.flatMap((group) => group.subjects.map((subject) => subject.id));
  if (ids.length === 0) return null;
  const { supabase, userId, timezone } = await loadMine();
  const { data } = await supabase
    .from("study_sessions")
    .select("subject_id, started_at, active_ms")
    .eq("user_id", userId)
    .in("subject_id", ids)
    .not("ended_at", "is", null)
    .is("archived_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data && { subjectId: data.subject_id, when: studiedOn(data.started_at, Number(data.active_ms), timezone) };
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

export type OpenStrip = Pick<
  OpenSession,
  "subjectName" | "subjectColor" | "paused" | "elapsedMs" | "serverNow" | "pausedForMs" | "pomodoro"
>;

const NOTHING = { session: null, watch: null };

// A sessão aberta para a faixa das abas e o aviso do pomodoro, em qualquer tela. O RLS só mostra sessão aberta à
// própria pessoa; sem login ou com erro, não há o que mostrar (e a tela não pode cair por causa disso).
export async function loadOpenStrip(): Promise<{ session: OpenStrip | null; watch: PomodoroWatch | null }> {
  if (!isSupabaseConfigured()) return NOTHING;
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("study_sessions")
    .select("id, last_resumed_at, active_ms, paused_at, focus_ms, break_ms, subjects(name, color)")
    .is("ended_at", null)
    .maybeSingle();
  if (error || !row) return NOTHING;

  const clock = await supabase.rpc("study_clock");
  if (clock.error || typeof clock.data !== "string") return NOTHING;

  const serverNow = clock.data;
  const activeMs = Number(row.active_ms);
  const focusMs = Number(row.focus_ms);
  const paused = row.paused_at !== null;
  const subject = row.subjects as unknown as { name: string; color: string } | null;
  const session: OpenStrip = {
    subjectName: subject?.name ?? "Matéria",
    subjectColor: subject?.color ?? "",
    paused,
    elapsedMs: elapsedMs({ ...row, active_ms: activeMs, focus_ms: focusMs }, serverNow),
    serverNow,
    pausedForMs: row.paused_at === null ? 0 : Date.parse(serverNow) - Date.parse(row.paused_at),
    pomodoro: focusMs ? { focusMs, breakMs: Number(row.break_ms), targetMs: focusTargetMs(activeMs, focusMs) } : null,
  };
  if (!session.pomodoro) return { session, watch: null };

  const { phase, remainingMs } = pomodoroPhase({ ...session.pomodoro, ...session });
  return { session, watch: { id: row.id, block: `${row.id}:${row.last_resumed_at}`, serverNow, paused, phase, remainingMs } };
}
