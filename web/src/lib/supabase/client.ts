import { createBrowserClient } from "@supabase/ssr";
import { assertSupabaseEnv, cookieOptions, supabasePublishableKey, supabaseUrl } from "./env";

export function createClient() {
  assertSupabaseEnv();
  return createBrowserClient(supabaseUrl, supabasePublishableKey, { cookieOptions });
}
