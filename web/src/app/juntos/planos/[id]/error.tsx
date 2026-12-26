"use client";

import { LoadError, type ErrorProps } from "@/components/ui/load-error";

export default function SharedPlanError({ retry }: ErrorProps) {
  return (
    <LoadError
      retry={retry}
      heading="Plano"
      title="Não deu para carregar o plano"
      detail="Confira a conexão e tente de novo."
      exit={{ href: "/juntos", label: "Ir para Juntos" }}
    />
  );
}
