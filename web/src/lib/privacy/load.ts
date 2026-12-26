import "server-only";

import { requireSession } from "@/lib/subjects/load";
import { PRIVACY_COLUMNS, type PrivacySettings } from "./settings";

export async function loadPrivacy(): Promise<PrivacySettings> {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("privacy_settings")
    .select(PRIVACY_COLUMNS.join(", "))
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) throw new Error("Não foi possível carregar a privacidade.");
  return data as unknown as PrivacySettings;
}
