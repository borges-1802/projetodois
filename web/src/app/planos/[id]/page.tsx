import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PlanOutline } from "@/components/plans/plan-outline";
import { UndoImport } from "@/components/plans/undo-import";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { success } from "@/lib/forms/notice";
import { loadPlan } from "@/lib/plans/load";
import { sizeOf } from "@/lib/plans/outline";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Plano" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ importado?: string }> };

export default function PlanPage(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10 lg:max-w-5xl">
      <Suspense fallback={<Waiting label="Carregando o plano" />}>
        <PlanView {...props} />
      </Suspense>
    </main>
  );
}

async function PlanView({ params, searchParams }: Props) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  const plan = await loadPlan(id);
  if (!plan) notFound();
  const { importado } = await searchParams;

  return (
    <>
      <PageHeader title={plan.title} href={`/materias/${plan.subjectId}`} link="Voltar" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-12">
        <div className="min-w-0 space-y-4">
          {importado === "1" && <Notice message={success("Plano importado")} />}
          <p className="text-ink-muted">{sizeOf(plan.blocks)}</p>
          <PlanOutline blocks={plan.blocks} showStatus color={plan.color} />
        </div>
        {plan.untouched && <UndoImport planId={plan.id} subjectId={plan.subjectId} />}
      </div>
    </>
  );
}
