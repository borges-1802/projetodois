"use server";

import { refresh } from "next/cache";
import type { NoticeMessage } from "@/lib/forms/notice";
import { PRIVACY_ERROR, privacyChangeSchema } from "@/lib/privacy/settings";
import { requireSession } from "@/lib/subjects/load";

// UC07 (#25): cada pessoa altera só a própria linha, com a sessão dela (RLS e grant por coluna).

export async function setPrivacy(column: string, hidden: boolean): Promise<NoticeMessage | null> {
  const parsed = privacyChangeSchema.safeParse({ column, hidden });
  if (!parsed.success) return PRIVACY_ERROR;

  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("privacy_settings")
    .update({ [parsed.data.column]: parsed.data.hidden })
    .eq("user_id", userId)
    .select("user_id");

  // sem linha alterada o banco não reclama: sem esta conferência a tela diria que ocultou sem ter ocultado
  if (error || data?.length !== 1) return PRIVACY_ERROR;
  refresh();
  return null;
}
