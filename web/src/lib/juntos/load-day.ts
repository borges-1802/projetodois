import "server-only";

import { splitDay, type DayRow, type DaySubject, type PersonDay } from "./day";
import { assignIdentities } from "./identity";
import { dayRange, formatTime, isDay } from "@/lib/history/time";
import { todayIn } from "@/lib/subjects/format";
import { requireSession } from "@/lib/subjects/load";

export type TogetherDay = { day: string; today: string; people: PersonDay[] };

// Sessões encerradas dos dois no dia, no fuso de quem olha. Sem filtro por user_id de propósito: o RLS devolve as
// da própria pessoa e, do outro, só o que can_view('hours') libera. Retorna null se algo não carregar.
export async function loadTogetherDay(requested: string | undefined): Promise<TogetherDay | null> {
  const { supabase, userId } = await requireSession();

  const profiles = await supabase.from("profiles").select("user_id, display_name, created_at, timezone");
  if (profiles.error) return null;

  const timezone = profiles.data.find((row) => row.user_id === userId)?.timezone ?? "America/Sao_Paulo";
  const today = todayIn(timezone);
  const day = isDay(requested) && requested <= today ? requested : today;
  const range = dayRange(day, timezone);

  const [sessions, subjects] = await Promise.all([
    supabase
      .from("study_sessions")
      .select("id, user_id, subject_id, started_at, active_ms")
      .not("ended_at", "is", null)
      .is("archived_at", null)
      .gte("started_at", range.from)
      .lt("started_at", range.to)
      .order("started_at", { ascending: true }),
    supabase.from("subjects").select("id, name, color"),
  ]);
  if (sessions.error || subjects.error) return null;

  const people = splitDay(
    userId,
    assignIdentities(profiles.data),
    sessions.data as DayRow[],
    subjects.data as DaySubject[],
    (iso) => formatTime(iso, timezone),
  );
  return { day, today, people };
}
