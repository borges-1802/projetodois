"use client";

import { LoadError, type ErrorProps } from "@/components/ui/load-error";

export default function ErrorPage({ retry }: ErrorProps) {
  return (
    <LoadError
      retry={retry}
      heading="Não deu para abrir"
      title="Não deu para carregar esta tela"
      detail="Confira a conexão. Se havia uma sessão aberta, ela continua contando."
      exit={{ href: "/hoje", label: "Ir para Hoje" }}
    />
  );
}
