"use client";

import { LoadError, type ErrorProps } from "@/components/ui/load-error";

export default function PlanError({ retry }: ErrorProps) {
  return (
    <LoadError
      retry={retry}
      heading="Plano"
      title="Não deu para carregar o plano"
      detail="O que você já marcou e anotou continua salvo."
      exit={{ href: "/materias", label: "Ir para Matérias" }}
    />
  );
}
