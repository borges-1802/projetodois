import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SharedPlan } from "@/components/plans/shared-plan";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { NAME_COLOR } from "@/lib/juntos/identity";
import { loadSharedPlan } from "@/lib/plans/load";
import { idSchema } from "@/lib/subjects/schema";

export const metadata: Metadata = { title: "Plano compartilhado" };

type Props = { params: Promise<{ id: string }> };

export default function SharedPlanPage(props: Props) {
  return (
    <Page wide>
      <Suspense fallback={<Waiting label="Carregando o plano" shape="plan" />}>
        <SharedPlanView {...props} />
      </Suspense>
    </Page>
  );
}

async function SharedPlanView({ params }: Props) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  const plan = (await loadSharedPlan(id)) ?? notFound();

  return (
    <>
      <div className="space-y-2">
        <PageHeader title={plan.title} back={{ href: "/juntos", label: "Juntos" }} />
        <p className="wrap-anywhere text-ink-muted">
          {plan.subject?.name ?? "Matéria"}. Plano de <span className={NAME_COLOR[plan.owner.identity]}>{plan.owner.name}</span>, só para leitura.
        </p>
      </div>
      <SharedPlan blocks={plan.blocks} notes={plan.notes} color={plan.subject?.color ?? null} />
    </>
  );
}
