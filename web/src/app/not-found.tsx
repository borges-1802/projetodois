import { ButtonLink } from "@/components/ui/button-link";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";

export default function NotFound() {
  return (
    <Page>
      <PageHeader title="Página não encontrada" />
      <ButtonLink href="/hoje" variant="secondary">
        Ir para Hoje
      </ButtonLink>
    </Page>
  );
}
