import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { MuteForm } from "@/components/push/mute-form";
import { NotificationsForm } from "@/components/push/notifications-form";
import { describeMute, isMuted } from "@/lib/nudges/mute";
import { vapidConfig } from "@/lib/push/send";
import { requireSession } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Notificações" };

export default function NotificationsPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Notificações</h1>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Início
        </Link>
      </header>
      <section className="space-y-4">
        <h2 className="text-label">Neste aparelho</h2>
        <p className="text-body text-ink-muted">Em cada celular ou computador, ative separadamente.</p>
        <Suspense fallback={<div className="h-12 animate-pulse rounded-md bg-surface" />}>
          <Device />
        </Suspense>
      </section>
      <section className="space-y-4">
        <h2 className="text-label">Silenciar toques</h2>
        <p className="text-body text-ink-muted">Vale para todos os seus aparelhos. Quem toca não fica sabendo.</p>
        <Suspense fallback={<div className="h-12 animate-pulse rounded-md bg-surface" />}>
          <Mute />
        </Suspense>
      </section>
    </main>
  );
}

async function Device() {
  await requireSession();
  const config = vapidConfig();
  if (!config) return <p className="text-body text-ink-muted">As notificações ainda não foram configuradas no servidor.</p>;
  return <NotificationsForm publicKey={config.publicKey} />;
}

async function Mute() {
  const { supabase, userId } = await requireSession();
  const [mute, profile] = await Promise.all([
    supabase.from("nudge_mutes").select("muted_until").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
  ]);
  if (mute.error) return <p className="text-body text-ink-muted">Não foi possível carregar o silêncio.</p>;

  const until = mute.data?.muted_until;
  const timeZone = profile.data?.timezone ?? "America/Sao_Paulo";
  return <MuteForm muted={until && isMuted(until) ? describeMute(until, new Date(), timeZone) : null} />;
}
