import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EditSessionForm } from "@/components/history/edit-form";
import { loadSession } from "@/lib/history/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Editar sessão" };

type Params = Promise<{ id: string }>;

export default function EditSessionPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Editar sessão</h1>
        <Link href="/hoje" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Cancelar
        </Link>
      </header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-md bg-surface" />}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: { params: Params }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();

  // Só sessão encerrada da própria pessoa; a de outra pessoa responde "não encontrada".
  const session = await loadSession(id);
  if (!session) notFound();

  return <EditSessionForm session={session} />;
}
