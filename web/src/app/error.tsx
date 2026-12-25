"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";

// Falha ao carregar qualquer tela. Não mostra o erro original: em produção ele vem sem detalhes de propósito.
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-start gap-3 px-4 py-10">
      <div role="alert" className="space-y-3">
        <h1 className="font-display text-title">Não deu para carregar</h1>
        <p className="text-body text-ink-muted">Confira a conexão. Se havia uma sessão aberta, ela continua contando.</p>
      </div>
      <Button disabled={pending} onClick={() => startTransition(() => retry())}>
        {pending ? "Tentando" : "Tentar de novo"}
      </Button>
      <ButtonLink href="/" variant="secondary">
        Voltar ao início
      </ButtonLink>
    </main>
  );
}
