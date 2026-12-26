import "server-only";

import { assignIdentities } from "@/lib/juntos/identity";
import { loadPrivacy } from "@/lib/privacy/load";
import { requireSession } from "@/lib/subjects/load";

export type Viewer = { name: string; hiddenByPrivacy: boolean };

// Quem vê os planos desta pessoa, e se a Privacidade dela esconde todos. Nulo = ainda não há outra pessoa no grupo.
export async function loadViewer(): Promise<Viewer | null> {
  const { supabase, userId } = await requireSession();
  const [profiles, privacy] = await Promise.all([supabase.from("profiles").select("user_id, display_name, created_at"), loadPrivacy()]);
  if (profiles.error) throw new Error("Não foi possível carregar quem vê os planos.");
  const other = assignIdentities(profiles.data).find((person) => person.userId !== userId);
  return other ? { name: other.name, hiddenByPrivacy: privacy.hide_plan_progress } : null;
}
