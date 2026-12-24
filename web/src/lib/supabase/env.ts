// Variáveis públicas do Supabase. A chave publicável pode ir ao navegador: quem protege os dados é o RLS no banco.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const cookieOptions = { secure: process.env.NODE_ENV === "production" };

export function normalizeSiteUrl(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\/+$/, "");
}

export function isSupabaseConfigured() {
  return Boolean(supabaseUrl && supabasePublishableKey);
}

export function assertSupabaseEnv() {
  if (!isSupabaseConfigured()) {
    throw new Error(
      "Faltam NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY no .env.local",
    );
  }
}
