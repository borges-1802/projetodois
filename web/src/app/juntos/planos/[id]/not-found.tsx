import { ButtonLink } from "@/components/ui/button-link";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";

// O mesmo texto para qualquer causa: deixou de ser compartilhado, foi arquivado ou nunca existiu.
export default function SharedPlanNotFound() {
  return (
    <Page>
      <PageHeader title="Este plano não está disponível" back={{ href: "/juntos", label: "Juntos" }} />
      <p className="text-ink-muted">Volte para Juntos para ver o que há agora.</p>
      <ButtonLink href="/juntos">Ir para Juntos</ButtonLink>
    </Page>
  );
}
