import type { Metadata } from "next";
import { Suspense } from "react";
import { PrivacyForm } from "@/components/privacy/privacy-form";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadPrivacy } from "@/lib/privacy/load";

export const metadata: Metadata = { title: "Privacidade" };

export default function PrivacyPage() {
  return (
    <Page>
      <PageHeader title="Privacidade" back={{ href: "/eu", label: "Eu" }} />
      <p className="text-body text-ink-muted">
        Ligado, o outro vê. Desligado, some para ele na hora. Semestres e matérias continuam visíveis para os dois.
      </p>
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Settings />
      </Suspense>
    </Page>
  );
}

async function Settings() {
  return <PrivacyForm settings={await loadPrivacy()} />;
}
