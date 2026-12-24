import "server-only";

import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { assertSupabaseEnv, cookieOptions, supabasePublishableKey, supabaseUrl } from "./env";


export async function createClient() {
  const cookieStore = await cookies();
  await io();
  assertSupabaseEnv();

  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookieOptions,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Chamado de um Server Component: não dá para gravar cookie aqui.
          // O proxy já renova a sessão a cada requisição.
        }
      },
    },
  });
}
