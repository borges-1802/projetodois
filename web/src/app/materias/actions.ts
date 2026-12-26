"use server";

import { redirect } from "next/navigation";
import { SAVE_FAILED, type NoticeMessage } from "@/lib/forms/notice";
import { createClient } from "@/lib/supabase/server";
import { idSchema, parseSemester, parseSubject, type FieldErrors } from "@/lib/subjects/schema";

// UC03 (#30, #31): semestres e matérias. Tudo roda com a sessão da pessoa (o RLS vale): o dono vem do banco
// (default auth.uid()), nunca do formulário. Só os campos conhecidos são lidos, e tudo passa pelo Zod.

export type FormState = { message?: NoticeMessage; fieldErrors?: FieldErrors } | null;

// Lê só os campos esperados, sempre como texto. O que mais vier no formulário é ignorado.
function read(formData: FormData, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const value = formData.get(key);
    out[key] = typeof value === "string" ? value : "";
  }
  return out;
}

function readId(formData: FormData): string | null {
  const value = formData.get("id");
  if (typeof value !== "string" || value === "") return null;
  const parsed = idSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

async function currentSupabase() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  return supabase;
}

export async function saveSemester(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseSemester(read(formData, ["name", "starts_on", "ends_on"]));
  if (!parsed.ok) return { fieldErrors: parsed.fieldErrors };

  const hasId = (formData.get("id") ?? "") !== "";
  const id = readId(formData);
  if (hasId && !id) return { message: SAVE_FAILED };

  const supabase = await currentSupabase();
  if (id) {
    const { data, error } = await supabase.from("semesters").update(parsed.data).eq("id", id).select("id");
    if (error || !data || data.length === 0) return { message: SAVE_FAILED };
  } else {
    const { error } = await supabase.from("semesters").insert(parsed.data);
    if (error) return { message: SAVE_FAILED };
  }
  redirect("/materias");
}

export async function saveSubject(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseSubject(read(formData, ["semester_id", "name", "color", "weekly_goal_hours", "teacher"]));
  if (!parsed.ok) return { fieldErrors: parsed.fieldErrors };

  const hasId = (formData.get("id") ?? "") !== "";
  const id = readId(formData);
  if (hasId && !id) return { message: SAVE_FAILED };

  const supabase = await currentSupabase();
  if (id) {
    const { data, error } = await supabase.from("subjects").update(parsed.data).eq("id", id).select("id");
    if (error || !data || data.length === 0) return { message: SAVE_FAILED };
  } else {
    const { error } = await supabase.from("subjects").insert(parsed.data);
    if (error) return { message: SAVE_FAILED };
  }
  redirect(id ? `/materias/${id}` : "/materias");
}

// Arquivar e desarquivar (D3: nada é apagado). O valor "archived" vem do botão, e só "1" arquiva.
async function setArchived(table: "semesters" | "subjects", formData: FormData) {
  const id = readId(formData);
  if (!id) redirect("/materias?erro=1");

  const supabase = await currentSupabase();
  const archivedAt = formData.get("archived") === "1" ? new Date().toISOString() : null;
  const { data, error } = await supabase.from(table).update({ archived_at: archivedAt }).eq("id", id).select("id");
  if (error || !data || data.length === 0) redirect("/materias?erro=1");
  redirect("/materias");
}

export async function archiveSemester(formData: FormData) {
  await setArchived("semesters", formData);
}

export async function archiveSubject(formData: FormData) {
  await setArchived("subjects", formData);
}
