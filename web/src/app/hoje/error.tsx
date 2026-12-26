"use client";

import { LoadError, type ErrorProps } from "@/components/ui/load-error";

export default function TodayError({ retry }: ErrorProps) {
  return (
    <LoadError
      retry={retry}
      heading="Hoje"
      title="Não deu para carregar o seu dia"
      detail="Se havia uma sessão aberta, ela continua contando."
      exit={{ href: "/materias", label: "Ir para Matérias" }}
    />
  );
}
