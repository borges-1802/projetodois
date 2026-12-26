import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DayFailure } from "@/components/juntos/day-failure";
import { LiveSides } from "@/components/juntos/live-sides";
import { TogetherDay } from "@/components/juntos/together-day";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadTogether } from "@/lib/juntos/load";
import { loadTogetherDay } from "@/lib/juntos/load-day";
import { readView } from "@/lib/views";

export const metadata: Metadata = { title: "Juntos" };

type SearchParams = Promise<{ dia?: string }>;

export default function JuntosPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page wide>
      <PageHeader title="Juntos" />
      <div className="mx-auto w-full max-w-lg">
        <Suspense fallback={<Waiting label="Carregando" shape="together" />}>
          <Together />
        </Suspense>
      </div>
      <Suspense fallback={<Waiting label="Carregando o tempo de vocês" shape="sessions" />}>
        <Day searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function Together() {
  const together = await loadTogether();
  if (!together) redirect("/login");

  const view = readView((await cookies()).get("ver-juntos")?.value);
  return <LiveSides {...together} view={view} />;
}

async function Day({ searchParams }: { searchParams: SearchParams }) {
  const { dia } = await searchParams;
  const day = await loadTogetherDay(dia);
  return day ? <TogetherDay {...day} /> : <DayFailure />;
}
