import "server-only";

import { assignIdentities, type Person } from "./identity";
import { createClient } from "@/lib/supabase/server";

export type TogetherData = { meId: string; people: Person[] } | null;

// Lê só os perfis. O RLS devolve o da própria pessoa e o de quem está no mesmo grupo; nada além disso.
// Status e tempo de estudo entram com a #43, pela tabela protegida por can_view.
// Retorna null sem sessão ou sem perfil; quem chama redireciona.
export async function loadTogether(): Promise<TogetherData> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data, error } = await supabase.from("profiles").select("user_id, display_name, created_at");
  if (error) throw new Error("Não foi possível carregar o Juntos.");

  const people = assignIdentities(data ?? []);
  if (!people.some((person) => person.userId === auth.user.id)) return null;

  return { meId: auth.user.id, people };
}
