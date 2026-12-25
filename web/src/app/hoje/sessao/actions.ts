"use server";

import { redirect } from "next/navigation";
import { warning, type NoticeMessage } from "@/lib/forms/notice";
import { archiveSchema, editSchema, historyMessage, HISTORY_ERROR, INVALID_TIME, TOO_LONG } from "@/lib/history/schema";
import { pauseMinutes } from "@/lib/history/time";
import { requireSession } from "@/lib/subjects/load";
import { fromLocalInput, toLocalInput } from "@/lib/timer/time";

// UC24 (#40, #41): editar e arquivar sessões encerradas. Tudo pelas funções do banco, com a sessão da pessoa.

const DAY_MS = 86_400_000;

export type HistoryState = NoticeMessage | null;

export async function saveSession(_previous: HistoryState, formData: FormData): Promise<HistoryState> {
  const parsed = editSchema.safeParse({
    id: formData.get("id"),
    subject_id: formData.get("subject_id"),
    start_local: formData.get("start_local"),
    end_local: formData.get("end_local"),
    pause_minutes: formData.get("pause_minutes"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message;
    return issue ? warning(issue.replace(/\.$/, "")) : HISTORY_ERROR;
  }
  const input = parsed.data;

  const { supabase, userId } = await requireSession();
  const [session, profile] = await Promise.all([
    supabase
      .from("study_sessions")
      .select("started_at, ended_at, active_ms")
      .eq("id", input.id)
      .eq("user_id", userId)
      .not("ended_at", "is", null)
      .maybeSingle(),
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
  ]);
  if (session.error || !session.data) return historyMessage("stale");
  const old = session.data;
  const zone = profile.data?.timezone ?? "America/Sao_Paulo";

  // Campo que a pessoa não mudou vai como nulo: o banco mantém o valor exato, com os segundos.
  const changed = (local: string, saved: string) => (local === toLocalInput(Date.parse(saved), zone) ? null : local);
  const startLocal = changed(input.start_local, old.started_at);
  const endLocal = changed(input.end_local, old.ended_at);
  const start = startLocal === null ? null : fromLocalInput(startLocal, zone);
  const end = endLocal === null ? null : fromLocalInput(endLocal, zone);
  if ((startLocal !== null && !start) || (endLocal !== null && !end)) return INVALID_TIME;
  const samePause = input.pause_minutes === pauseMinutes(old.started_at, old.ended_at, Number(old.active_ms));

  const { data, error } = await supabase.rpc("edit_study_session", {
    p_session_id: input.id,
    p_subject_id: input.subject_id,
    p_start: start?.toISOString() ?? null,
    p_end: end?.toISOString() ?? null,
    p_pause_minutes: samePause ? null : input.pause_minutes,
  });
  const message = error ? HISTORY_ERROR : historyMessage(data);
  if (message === INVALID_TIME) {
    const length = (end?.getTime() ?? Date.parse(old.ended_at)) - (start?.getTime() ?? Date.parse(old.started_at));
    return length > DAY_MS ? TOO_LONG : INVALID_TIME;
  }
  if (message) return message;
  redirect(`/hoje?dia=${input.start_local.slice(0, 10)}`);
}

export async function setSessionArchived(_previous: HistoryState, formData: FormData): Promise<HistoryState> {
  const parsed = archiveSchema.safeParse({ id: formData.get("id"), archived: formData.get("archived") });
  if (!parsed.success) return HISTORY_ERROR;

  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc("archive_study_session", {
    p_session_id: parsed.data.id,
    p_archived: parsed.data.archived === "1",
  });
  const message = error ? HISTORY_ERROR : historyMessage(data);
  if (message) return message;

  const day = formData.get("day");
  redirect(typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `/hoje?dia=${day}` : "/hoje");
}
