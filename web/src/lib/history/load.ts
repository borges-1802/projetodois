import "server-only";

import { loadMine } from "@/lib/subjects/load";
import { todayIn } from "@/lib/subjects/format";
import { toLocalInput } from "@/lib/timer/time";
import { dayRange, formatDuration, formatTime, isDay, pauseMinutes, shortDay } from "./time";

const COLUMNS = "id, subject_id, started_at, ended_at, active_ms, edited_at, archived_at";

type Row = {
  id: string;
  subject_id: string;
  started_at: string;
  ended_at: string;
  active_ms: number;
  edited_at: string | null;
  archived_at: string | null;
};

export type DaySession = {
  id: string;
  subjectName: string;
  subjectColor: string;
  from: string;
  to: string;
  activeMs: number;
  edited: boolean;
  archived: boolean;
};

// Sessões ENCERRADAS que começaram no dia. O filtro por user_id é obrigatório: o RLS também devolve as do outro.
export async function loadDay(requested: string | undefined, showArchived: boolean) {
  const { supabase, userId, subjects, timezone } = await loadMine();
  const today = todayIn(timezone);
  const day = isDay(requested) && requested <= today ? requested : today;
  const range = dayRange(day, timezone);

  let query = supabase
    .from("study_sessions")
    .select(COLUMNS)
    .eq("user_id", userId)
    .not("ended_at", "is", null)
    .gte("started_at", range.from)
    .lt("started_at", range.to)
    .order("started_at", { ascending: true });
  if (!showArchived) query = query.is("archived_at", null);

  const { data, error } = await query;
  if (error) throw new Error("Não foi possível carregar as sessões.");

  const sessions: DaySession[] = ((data ?? []) as Row[]).map((row) => {
    const subject = subjects.find((s) => s.id === row.subject_id);
    return {
      id: row.id,
      subjectName: subject?.name ?? "Matéria",
      subjectColor: subject?.color ?? "",
      from: formatTime(row.started_at, timezone),
      to: formatTime(row.ended_at, timezone),
      activeMs: Number(row.active_ms),
      edited: row.edited_at !== null,
      archived: row.archived_at !== null,
    };
  });
  const totalMs = sessions.filter((s) => !s.archived).reduce((sum, s) => sum + s.activeMs, 0);

  return { day, today, sessions, totalMs };
}

// Uma sessão encerrada da própria pessoa, pronta para o formulário. null = não existe para ela.
export async function loadSession(id: string) {
  const { supabase, userId, subjects, semesters, timezone } = await loadMine();
  const { data, error } = await supabase
    .from("study_sessions")
    .select(COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .not("ended_at", "is", null)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar a sessão.");
  const row = data as Row | null;
  if (!row) return null;

  // Matérias ativas, mais a atual da sessão mesmo que tenha sido arquivada.
  const open = new Set(semesters.filter((s) => s.archived_at === null).map((s) => s.id));
  const options = subjects
    .filter((s) => s.id === row.subject_id || (s.archived_at === null && open.has(s.semester_id)))
    .map((s) => ({ id: s.id, name: s.name }));

  const start = toLocalInput(Date.parse(row.started_at), timezone);
  return {
    id: row.id,
    subjectId: row.subject_id,
    start,
    end: toLocalInput(Date.parse(row.ended_at), timezone),
    pause: pauseMinutes(row.started_at, row.ended_at, Number(row.active_ms)),
    day: start.slice(0, 10),
    archived: row.archived_at !== null,
    options,
  };
}

export type RecentSession = { id: string; day: string; from: string; to: string; duration: string };

// As últimas sessões encerradas de uma matéria da própria pessoa.
export async function loadRecentOf(subjectId: string, limit = 5): Promise<RecentSession[]> {
  const { supabase, userId, timezone } = await loadMine();
  const { data, error } = await supabase
    .from("study_sessions")
    .select("id, started_at, ended_at, active_ms")
    .eq("user_id", userId)
    .eq("subject_id", subjectId)
    .not("ended_at", "is", null)
    .is("archived_at", null)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Não foi possível carregar as sessões.");
  const today = todayIn(timezone);
  return data.map((row) => ({
    id: row.id,
    day: shortDay(toLocalInput(Date.parse(row.started_at), timezone).slice(0, 10), today),
    from: formatTime(row.started_at, timezone),
    to: formatTime(row.ended_at, timezone),
    duration: formatDuration(Number(row.active_ms)),
  }));
}
