import type { Metadata } from "next";
import { Suspense } from "react";
import { PrivacyForm } from "@/components/privacy/privacy-form";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { PRIVACY_COLUMNS, type PrivacySettings } from "@/lib/privacy/settings";
import { requireSession } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Privacidade" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Privacidade" />
      <p className="text-body text-ink-muted">
        Ligado, o outro vê. Desligado, some para ele na hora. Semestres e matérias continuam visíveis para os dois.
      </p>
      <Suspense fallback={<Waiting label="Carregando" />}>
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
