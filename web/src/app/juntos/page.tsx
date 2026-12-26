import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LiveSides } from "@/components/juntos/live-sides";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadTogether } from "@/lib/juntos/load";
import { readView } from "@/lib/views";

export const metadata: Metadata = { title: "Juntos" };

export default function JuntosPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Juntos" />
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Together />
      </Suspense>
    </main>
  );
}

async function Together() {
  const together = await loadTogether();
  if (!together) redirect("/login");

  const view = readView((await cookies()).get("ver-juntos")?.value);
  return <LiveSides {...together} view={view} />;
}
