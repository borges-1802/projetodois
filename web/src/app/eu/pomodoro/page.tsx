import type { Metadata } from "next";
import { Suspense } from "react";
import { PomodoroSettings } from "@/components/timer/timer-panel";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadPomodoroMinutes } from "@/lib/timer/load";

export const metadata: Metadata = { title: "Pomodoro" };

export default function PomodoroPage() {
  return (
    <Page>
      <PageHeader title="Pomodoro" back={{ href: "/eu", label: "Eu" }} />
      <p className="text-ink-muted">Depois de cada bloco de foco, o cronômetro pausa sozinho e avisa.</p>
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Settings />
      </Suspense>
    </Page>
  );
}

async function Settings() {
  const minutes = await loadPomodoroMinutes();
  return <PomodoroSettings minutes={minutes} />;
}
