import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LiveSides } from "@/components/juntos/live-sides";
import { loadTogether } from "@/lib/juntos/load";

export const metadata: Metadata = { title: "Juntos" };

export default function JuntosPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Juntos</h1>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Início
        </Link>
      </header>
      <Suspense fallback={<div className="h-72 animate-pulse rounded-xl bg-surface" />}>
        <Together />
      </Suspense>
    </main>
  );
}

async function Together() {
  const together = await loadTogether();
  if (!together) redirect("/login");

  return <LiveSides {...together} />;
}
