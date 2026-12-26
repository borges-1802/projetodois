"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { danger } from "@/lib/forms/notice";

// Só esta parte falha: o resto do Juntos continua na tela.
export function SectionFailure({ title, failure }: { title: string; failure: string }) {
  const router = useRouter();
  const titleId = useId();
  const [pending, startTransition] = useTransition();
  return (
    <section aria-labelledby={titleId} className="space-y-2">
      <h2 id={titleId} className="font-display text-heading">
        {title}
      </h2>
      <Notice message={danger(failure, "Confira a conexão e tente de novo.")} />
      <Button variant="secondary" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
        {pending ? "Tentando" : "Tentar de novo"}
      </Button>
    </section>
  );
}
