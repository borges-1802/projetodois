"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Notice } from "@/components/ui/notice";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { danger } from "@/lib/forms/notice";

export type ErrorProps = { error: unknown; retry: () => void };

// Falha ao carregar uma tela. Não mostra o erro original: em produção ele vem sem detalhes de propósito.
export function LoadError({
  retry,
  heading,
  title,
  detail,
  exit,
}: {
  retry: () => void;
  heading: string;
  title: string;
  detail: string;
  exit: { href: string; label: string };
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Page>
      <PageHeader title={heading} />
      <Notice message={danger(title, detail)} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button disabled={pending} onClick={() => startTransition(() => retry())}>
          {pending ? "Tentando" : "Tentar de novo"}
        </Button>
        <ButtonLink href={exit.href} variant="secondary">
          {exit.label}
        </ButtonLink>
      </div>
    </Page>
  );
}
