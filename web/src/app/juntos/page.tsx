import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LiveSides } from "@/components/juntos/live-sides";
import { OtherPlansSection } from "@/components/juntos/other-plans";
import { SectionFailure } from "@/components/juntos/section-failure";
import { TogetherDay } from "@/components/juntos/together-day";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadTogether } from "@/lib/juntos/load";
import { loadTogetherDay } from "@/lib/juntos/load-day";
import { loadOtherPlans } from "@/lib/juntos/load-plans";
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
      <Suspense fallback={<Waiting label="Carregando os planos" shape="progress" />}>
        <Plans />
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
  return day ? <TogetherDay {...day} /> : <SectionFailure title="Tempo de vocês" failure="Não foi possível carregar o tempo" />;
}

async function Plans() {
  const other = await loadOtherPlans();
  if (other === "failed") return <SectionFailure title="Planos" failure="Não foi possível carregar os planos" />;
  return other && <OtherPlansSection {...other} />;
}
