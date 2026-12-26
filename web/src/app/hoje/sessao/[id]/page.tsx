import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EditSessionForm } from "@/components/history/edit-form";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { loadSession } from "@/lib/history/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Editar sessão" };

type Params = Promise<{ id: string }>;

export default function EditSessionPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Editar sessão" href="/hoje" link="Cancelar" />
      <Suspense fallback={<Waiting label="Carregando" />}>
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
