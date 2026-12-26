import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { StudyPlan } from "@/components/plans/study-plan";
import { UndoImport } from "@/components/plans/undo-import";
import { Notice } from "@/components/ui/notice";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { RichText } from "@/components/ui/rich-text";
import { Waiting } from "@/components/ui/waiting";
import { success } from "@/lib/forms/notice";
import { loadPlan } from "@/lib/plans/load";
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
  const plan = await loadPlan(id);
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
          (plan.notes || plan.untouched) && (
            <>
              {plan.notes && (
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                    <span className="font-display text-heading">Notas do plano</span>
                    <span aria-hidden className="text-title leading-none text-ink-muted before:content-['+'] group-open:before:content-['−']" />
                  </summary>
                  <RichText text={plan.notes} />
                </details>
              )}
              {plan.untouched && <UndoImport planId={plan.id} subjectId={plan.subject.id} />}
            </>
          )
        }
      />
    </>
  );
}
