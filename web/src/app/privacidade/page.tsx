import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PrivacyForm } from "@/components/privacy/privacy-form";
import { PRIVACY_COLUMNS, type PrivacySettings } from "@/lib/privacy/settings";
import { requireSession } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Privacidade" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Privacidade</h1>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Início
        </Link>
      </header>
      <p className="text-body text-ink-muted">
        Você sempre vê os seus dados. O que você ocultar deixa de aparecer para o outro na hora. Semestres e matérias
        continuam visíveis para os dois.
      </p>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-md bg-surface" />}>
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("privacy_settings")
    .select(PRIVACY_COLUMNS.join(", "))
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) throw new Error("Não foi possível carregar a privacidade.");

  return <PrivacyForm settings={data as unknown as PrivacySettings} />;
}
