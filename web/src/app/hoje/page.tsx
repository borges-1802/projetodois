import type { Metadata } from "next";
import { Suspense } from "react";
import { DayList } from "@/components/history/day-list";
import { TimerPanel } from "@/components/timer/timer-panel";
import { ButtonLink } from "@/components/ui/button-link";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadDay } from "@/lib/history/load";
import { loadToday } from "@/lib/timer/load";

export const metadata: Metadata = { title: "Hoje" };

type SearchParams = Promise<{ dia?: string; arquivadas?: string }>;

export default function TodayPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-10 px-4 py-10">
      <PageHeader title="Hoje" />
      <Suspense fallback={<Waiting label="Carregando o cronômetro" />}>
        <Timer />
      </Suspense>
      <Suspense fallback={<Waiting label="Carregando as sessões" />}>
        <History searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function History({ searchParams }: { searchParams: SearchParams }) {
  const { dia, arquivadas } = await searchParams;
  const showArchived = arquivadas === "1";
  const day = await loadDay(dia, showArchived);

  return <DayList {...day} showArchived={showArchived} />;
}

async function Timer() {
  const { session, groups, minutes } = await loadToday();

  if (!session && groups.length === 0) {
    return (
      <section className="space-y-4">
        <p className="text-body text-ink-muted">Cadastre uma matéria para começar a cronometrar.</p>
        <ButtonLink href="/materias">Ir para Matérias</ButtonLink>
      </section>
    );
  }

  return <TimerPanel session={session} groups={groups} minutes={minutes} />;
}
