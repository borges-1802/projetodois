import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ImportPlan } from "@/components/plans/import-plan";
import { Page } from "@/components/ui/page";
import { Waiting } from "@/components/ui/waiting";
import { loadMine } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Importar plano" };

type Params = Promise<{ id: string }>;

export default function ImportPlanPage({ params }: { params: Params }) {
  return (
    <Page wide>
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Importer params={params} />
      </Suspense>
    </Page>
  );
}

async function Importer({ params }: { params: Params }) {
  const { id } = await params;
  const { semesters, subjects } = await loadMine();
  const subject = subjects.find((s) => s.id === id);
  if (!subject) notFound();
  // arquivada: a página da matéria explica o motivo
  if (subject.archived_at || semesters.find((s) => s.id === subject.semester_id)?.archived_at) redirect(`/materias/${id}`);
  return <ImportPlan subject={{ id: subject.id, name: subject.name, color: subject.color }} />;
}
