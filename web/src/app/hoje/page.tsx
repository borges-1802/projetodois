import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand/mark";
import { DayList } from "@/components/history/day-list";
import { NoSubjects } from "@/components/timer/no-subjects";
import { TimerPanel } from "@/components/timer/timer-panel";
import { Columns, Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadDay } from "@/lib/history/load";
import { loadMine } from "@/lib/subjects/load";
import { loadToday } from "@/lib/timer/load";

export const metadata: Metadata = { title: "Hoje" };

type SearchParams = Promise<{ dia?: string; arquivadas?: string }>;

export default function TodayPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page wide>
      {/* topo mais junto que o resto da página */}
      <div className="-mb-4 space-y-2">
        {/* no computador, o logo já está no menu lateral */}
        <div className="lg:hidden">
          <BrandMark />
        </div>
        <Suspense fallback={<PageHeader big title="Olá" />}>
          <Greeting />
        </Suspense>
      </div>
      <Columns
        aside={
          <Suspense fallback={<Waiting label="Carregando as sessões" shape="sessions" />}>
            <History searchParams={searchParams} />
          </Suspense>
        }
      >
        <Suspense fallback={<Waiting label="Carregando o cronômetro" shape="timer" />}>
          <Timer />
        </Suspense>
      </Columns>
    </Page>
  );
}

async function Greeting() {
  const { name, profileFailed } = await loadMine();
  // entrou com o Google, mas a conta não está liberada
  if (name === null && !profileFailed) redirect("/login?error=not_allowed");
  return <PageHeader big title={name ? `Olá, ${name}` : "Olá"} />;
}

async function History({ searchParams }: { searchParams: SearchParams }) {
  const { dia, arquivadas } = await searchParams;
  const showArchived = arquivadas === "1";
  const day = await loadDay(dia, showArchived);

  return <DayList {...day} showArchived={showArchived} />;
}

async function Timer() {
  const { session, groups, minutes, last } = await loadToday();

  if (!session && groups.length === 0) {
    const { semesters, subjects } = await loadMine();
    return <NoSubjects hasSemester={semesters.some((semester) => semester.archived_at === null)} hasArchived={subjects.length > 0} />;
  }

  return <TimerPanel session={session} groups={groups} minutes={minutes} last={last} />;
}
