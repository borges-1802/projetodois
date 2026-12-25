import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { NotificationsForm } from "@/components/push/notifications-form";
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
      <p className="text-body text-ink-muted">
        A escolha vale para este aparelho. Em cada celular ou computador, ative separadamente.
      </p>
      <Suspense fallback={<div className="h-12 animate-pulse rounded-md bg-surface" />}>
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  await requireSession();
  const config = vapidConfig();
  if (!config) return <p className="text-body text-ink-muted">As notificações ainda não foram configuradas no servidor.</p>;
  return <NotificationsForm publicKey={config.publicKey} />;
}
