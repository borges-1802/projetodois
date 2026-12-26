import type { Metadata } from "next";
import { Suspense } from "react";
import { MuteForm } from "@/components/push/mute-form";
import { NotificationsForm } from "@/components/push/notifications-form";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { describeMute, isMuted } from "@/lib/nudges/mute";
import { vapidConfig } from "@/lib/push/send";
import { requireSession } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Notificações" };

export default function NotificationsPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Notificações" />
      <section className="space-y-3">
        <h2 className="font-display text-heading">Neste aparelho</h2>
        <p className="text-body text-ink-muted">Em cada celular ou computador, ative separadamente.</p>
        <Suspense fallback={<Waiting label="Carregando" rows={0} />}>
          <Device />
        </Suspense>
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-heading">Silenciar toques</h2>
        <p className="text-body text-ink-muted">Vale para todos os seus aparelhos. Quem toca não fica sabendo.</p>
        <Suspense fallback={<Waiting label="Carregando" rows={0} />}>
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
