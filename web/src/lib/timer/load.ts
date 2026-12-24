import "server-only";

import { loadMine, type SubjectRow } from "@/lib/subjects/load";
import { orderSemesters, todayIn } from "@/lib/subjects/format";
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
};

export type SubjectGroup = { id: string; name: string; subjects: SubjectRow[] };

export async function loadToday(): Promise<{ session: OpenSession | null; groups: SubjectGroup[] }> {
  const { supabase, userId, semesters, subjects, timezone } = await loadMine();

  const open = await supabase
    .from("study_sessions")
    .select("id, subject_id, started_at, last_resumed_at, active_ms, paused_at")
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
      elapsedMs: elapsedMs({ ...row, active_ms: Number(row.active_ms) }, clock.data),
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

  return { session, groups };
}
