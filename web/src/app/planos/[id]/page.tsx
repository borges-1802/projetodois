import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PlanNotes } from "@/components/plans/block-details";
import { PlanVisibility } from "@/components/plans/plan-visibility";
import { StudyPlan } from "@/components/plans/study-plan";
import { UndoImport } from "@/components/plans/undo-import";
import { Notice } from "@/components/ui/notice";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { success } from "@/lib/forms/notice";
import { loadPlan } from "@/lib/plans/load";
import { loadViewer } from "@/lib/plans/load-visibility";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Plano" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ importado?: string; item?: string }> };

export default function PlanPage(props: Props) {
  return (
    <Page wide>
      <Suspense fallback={<Waiting label="Carregando o plano" shape="plan" />}>
        <PlanView {...props} />
      </Suspense>
    </Page>
  );
}

async function PlanView({ params, searchParams }: Props) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  const [plan, viewer] = await Promise.all([loadPlan(id), loadViewer()]);
  if (!plan) notFound();
  const { importado, item } = await searchParams;

  return (
    <>
      <PageHeader title={plan.title} back={{ href: `/materias/${plan.subject.id}`, label: plan.subject.name }} />
      {importado === "1" && plan.untouched && <Notice message={success("Plano importado")} />}
      <StudyPlan
        blocks={plan.blocks}
        color={plan.subject.color}
        openItem={idSchema.safeParse(item).success ? item : undefined}
        aside={
          <>
            {viewer &&
              (plan.archived ? (
                <p className="text-ink-muted">Está arquivado: {viewer.name} não vê este plano.</p>
              ) : (
                <PlanVisibility planId={plan.id} saved={plan.shown} viewer={viewer} />
              ))}
            {plan.notes && <PlanNotes>{plan.notes}</PlanNotes>}
            {plan.untouched && <UndoImport planId={plan.id} subjectId={plan.subject.id} />}
          </>
        }
      />
    </>
  );
}
