import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type SemesterRow = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  archived_at: string | null;
};

export type SubjectRow = {
  id: string;
  semester_id: string;
  name: string;
  color: string;
  weekly_goal_minutes: number | null;
  teacher: string | null;
  archived_at: string | null;
};

// Sessão da pessoa (o RLS vale em toda consulta). Sem sessão, vai para o login.
export async function requireSession() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  return { supabase, userId: auth.user.id };
}

// Semestres e matérias DESTA pessoa. O RLS também devolve os do outro do grupo (D10), por isso o filtro por
// user_id: a tela de gestão mostra só o que a pessoa pode editar.
export async function loadMine() {
  const { supabase, userId } = await requireSession();

  const [semesters, subjects, profile] = await Promise.all([
    supabase
      .from("semesters")
      .select("id, name, starts_on, ends_on, archived_at")
      .eq("user_id", userId)
      .order("starts_on", { ascending: false }),
    supabase
      .from("subjects")
      .select("id, semester_id, name, color, weekly_goal_minutes, teacher, archived_at")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
  ]);

  if (semesters.error || subjects.error) throw new Error("Não foi possível carregar as matérias.");

  return {
    supabase,
    userId,
    semesters: (semesters.data ?? []) as SemesterRow[],
    subjects: (subjects.data ?? []) as SubjectRow[],
    timezone: profile.data?.timezone ?? "America/Sao_Paulo",
  };
}
