import "server-only";

import { assignIdentities, type Person } from "./identity";
import type { StatusRow } from "./status";
import { photoUrls } from "@/lib/profile/photo";
import { createClient } from "@/lib/supabase/server";

export type TogetherData = { meId: string; people: Person[]; rows: StatusRow[] } | null;

// Perfis pelo RLS (a própria pessoa e o grupo) e status por together_status(), que já aplica can_view.
// Retorna null sem sessão ou sem perfil; quem chama redireciona.
export async function loadTogether(): Promise<TogetherData> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data, error } = await supabase.from("profiles").select("user_id, display_name, created_at, avatar_path, avatar_url");
  if (error) throw new Error("Não foi possível carregar o Juntos.");

  const photos = await photoUrls(supabase, data ?? []);
  const people = assignIdentities(data ?? []).map((person) => ({ ...person, photo: photos.get(person.userId) }));
  if (!people.some((person) => person.userId === auth.user.id)) return null;

  const status = await supabase.rpc("together_status");
  if (status.error) throw new Error("Não foi possível carregar o Juntos.");

  return { meId: auth.user.id, people, rows: (status.data ?? []) as StatusRow[] };
}
