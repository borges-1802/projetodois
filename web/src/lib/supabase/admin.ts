import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

// Chave de serviço: ignora o RLS. Só para o que a sessão da pessoa não pode ler; hoje, os aparelhos e o
// silêncio de quem recebe um toque (#56). Quem chama já conferiu no banco que o envio é permitido.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}
