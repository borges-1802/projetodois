import { PlanProgress } from "@/components/plans/plan-progress";
import { lineClasses, Meta, NUMBER, ROW } from "@/components/plans/outline-parts";
import { ButtonLink } from "@/components/ui/button-link";
import { MathText } from "@/components/ui/rich-text";
import { cn } from "@/lib/cn";
import type { OtherPlan, OtherPlans } from "@/lib/juntos/plans";
import { subjectColor } from "@/lib/subjects/colors";
import { Reveal } from "./reveal";

const plansOf = (name: string) => `Planos de ${name}`;

// Sem plano, oculto ou arquivado: a mesma tela, que nunca diz qual.
export function OtherPlansSection({ person, plans }: OtherPlans) {
  return (
    <section aria-labelledby="other-plans-title" className="space-y-5">
      <h2 id="other-plans-title" className="wrap-anywhere font-display text-heading">
        {plansOf(person.name)}
      </h2>
      {plans.length === 0 ? (
        <p className="text-ink-muted">Nada para mostrar.</p>
      ) : (
        <ul className="grid gap-10 lg:grid-cols-2 lg:gap-x-16">
          {plans.map((plan) => (
            <li key={plan.id} className="min-w-0 space-y-2">
              <PlanCard plan={plan} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PlanCard({ plan }: { plan: OtherPlan }) {
  const line = subjectColor(plan.color).margin;
  const open = plan.shared && (
    <ButtonLink href={`/juntos/planos/${plan.id}`} variant="secondary">
      Abrir o plano
    </ButtonLink>
  );
  return (
    <>
      <div className="wrap-anywhere">
        <p className="text-caption text-ink-muted">{plan.subject}</p>
        <h3 className="text-body-strong">{plan.title}</h3>
      </div>
      {plan.progress && <PlanProgress progress={plan.progress} color={plan.color} />}
      {plan.blocks.length === 0 ? (
        open
      ) : (
        <Reveal show="Ver os blocos" hide="Fechar os blocos" beside={open}>
          <ol>
            {plan.blocks.map((block) => (
              <li key={block.id} className={ROW}>
                <span aria-hidden className={cn(NUMBER, "pt-2.5")}>
                  {block.number}
                </span>
                <div className={cn("min-w-0 py-2.5", lineClasses(block.status, line))}>
                  <p className={cn("wrap-anywhere", block.status === "studying" && "font-semibold")}>
                    <MathText text={block.title} />
                  </p>
                  <Meta status={block.status}>{`${block.done} de ${block.total === 1 ? "1 item" : `${block.total} itens`}`}</Meta>
                </div>
              </li>
            ))}
          </ol>
        </Reveal>
      )}
    </>
  );
}
