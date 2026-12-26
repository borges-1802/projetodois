import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "./schema";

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

// Sessão da pessoa (o RLS vale em toda consulta). Sem sessão, vai para o login. Uma leitura só por tela.
export const requireSession = cache(async () => {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (!auth.user) {
    // servidor fora do ar não é falta de login: mostra a tela de erro, sem tirar a pessoa da conta
    const status = error?.status ?? 400;
    if (status === 0 || status >= 500) throw new Error("Não foi possível conferir a sessão.");
    redirect("/login");
  }
  return { supabase, userId: auth.user.id };
});

// Semestres e matérias DESTA pessoa. O RLS também devolve os do outro do grupo (D10), por isso o filtro por
// user_id: a tela de gestão mostra só o que a pessoa pode editar.
export const loadMine = cache(async () => {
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
    supabase.from("profiles").select("timezone, display_name").eq("user_id", userId).maybeSingle(),
  ]);

  if (semesters.error || subjects.error) throw new Error("Não foi possível carregar as matérias.");

  return {
    supabase,
    userId,
    semesters: (semesters.data ?? []) as SemesterRow[],
    subjects: (subjects.data ?? []) as SubjectRow[],
    timezone: profile.data?.timezone ?? "America/Sao_Paulo",
    // nulo = sem perfil visível: conta que não está liberada
    name: (profile.data?.display_name ?? null) as string | null,
    profileFailed: profile.error !== null,
  };
})

// Uma matéria DESTA pessoa. A de outra (que o RLS deixa ler, por ser do grupo) responde nulo.
export async function loadSubject(id: string) {
  if (!idSchema.safeParse(id).success) return null;
  const { semesters, subjects } = await loadMine();
  const subject = subjects.find((s) => s.id === id);
  if (!subject) return null;
  const semester = semesters.find((s) => s.id === subject.semester_id);
  return { subject, semester, semesters };
}
