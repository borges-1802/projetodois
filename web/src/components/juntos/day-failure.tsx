"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { danger } from "@/lib/forms/notice";

const FAILURE = danger("Não foi possível carregar o tempo", "Confira a conexão e tente de novo.");

// Só esta parte falha: o status dos dois continua na tela.
export function DayFailure() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <section aria-labelledby="day-failure-title" className="space-y-2">
      <h2 id="day-failure-title" className="font-display text-heading">
        Tempo de vocês
      </h2>
      <Notice message={FAILURE} />
      <Button variant="secondary" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
        {pending ? "Tentando" : "Tentar de novo"}
      </Button>
    </section>
  );
}
