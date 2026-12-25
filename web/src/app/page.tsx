import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IosInstallHint } from "@/components/pwa/ios-install-hint";
import { SignOutButton } from "@/components/push/sign-out-button";
import { createClient } from "@/lib/supabase/server";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <Suspense fallback={<div className="h-10 animate-pulse rounded-md bg-surface" />}>
        <Greeting />
      </Suspense>
      <Link
        href="/hoje"
        className="inline-flex min-h-11 items-center self-start rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset"
      >
        Hoje
      </Link>
      <Link
        href="/juntos"
        className="inline-flex min-h-11 items-center self-start rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset"
      >
        Juntos
      </Link>
      <Link
        href="/materias"
        className="inline-flex min-h-11 items-center self-start rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset"
      >
        Matérias
      </Link>
      <Link
        href="/perfil"
        className="inline-flex min-h-11 items-center self-start rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset"
      >
        Perfil
      </Link>
      <Link
        href="/privacidade"
        className="inline-flex min-h-11 items-center self-start rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset"
      >
        Privacidade
      </Link>
      <Link
        href="/notificacoes"
        className="inline-flex min-h-11 items-center self-start rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset"
      >
        Notificações
      </Link>
      <IosInstallHint />
      <p className="text-body text-ink-muted">Em desenvolvimento...</p>
    </main>
  );
}

async function Greeting() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (error) throw new Error("Não foi possível carregar o perfil.");
  if (!profile) redirect("/login?error=not_allowed");

  return (
    <header className="flex items-center justify-between">
      <h1 className="font-display text-title">Olá, {profile.display_name}</h1>
      <SignOutButton />
    </header>
  );
}
