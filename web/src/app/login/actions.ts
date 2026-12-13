"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isSupabaseConfigured, normalizeSiteUrl } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

// UC01: inicia o login com Google. O Supabase só aceita voltar para URLs cadastradas em Authentication > URL Configuration.
export async function signInWithGoogle() {
  if (!isSupabaseConfigured()) redirect("/login");
  // Em produção a URL de retorno vem só da configuração (falha fechada); o cabeçalho Origin só vale em desenvolvimento.
  const siteUrl = normalizeSiteUrl(
    normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL) ||
      (process.env.NODE_ENV === "production" ? null : (await headers()).get("origin")),
  );
  if (!siteUrl) redirect("/login?error=auth");

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${siteUrl}/auth/callback`,
      queryParams: { prompt: "select_account" },
    },
  });

  if (error || !data.url) {
    redirect("/login?error=auth");
  }

  redirect(data.url);
}
