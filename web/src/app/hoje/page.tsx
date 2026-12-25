import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { DayList } from "@/components/history/day-list";
import { TimerPanel } from "@/components/timer/timer-panel";
import { ButtonLink } from "@/components/ui/button-link";
import { loadDay } from "@/lib/history/load";
import { loadToday } from "@/lib/timer/load";

export const metadata: Metadata = { title: "Hoje" };

type SearchParams = Promise<{ dia?: string; arquivadas?: string }>;

export default function TodayPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Hoje</h1>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Início
        </Link>
      </header>
      <Suspense fallback={<div className="h-48 animate-pulse rounded-md bg-surface" />}>
        <Timer />
      </Suspense>
      <Suspense fallback={<div className="h-32 animate-pulse rounded-md bg-surface" />}>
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
