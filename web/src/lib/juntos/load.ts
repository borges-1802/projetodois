import "server-only";

import { assignIdentities, type Person } from "./identity";
import type { StatusRow } from "./status";
import { photoUrls } from "@/lib/profile/photo";
import { requireSession } from "@/lib/subjects/load";

export type TogetherData = { meId: string; people: Person[]; rows: StatusRow[] } | null;

// Perfis pelo RLS (a própria pessoa e o grupo) e status por together_status(), que já aplica can_view.
// Retorna null sem perfil; quem chama redireciona.
export async function loadTogether(): Promise<TogetherData> {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase.from("profiles").select("user_id, display_name, created_at, avatar_path, avatar_url");
  if (error) throw new Error("Não foi possível carregar o Juntos.");

  const photos = await photoUrls(supabase, data ?? []);
  const people = assignIdentities(data ?? []).map((person) => ({ ...person, photo: photos.get(person.userId) }));
  if (!people.some((person) => person.userId === userId)) return null;

  const status = await supabase.rpc("together_status");
  if (status.error) throw new Error("Não foi possível carregar o Juntos.");

  return { meId: userId, people, rows: (status.data ?? []) as StatusRow[] };
}
