import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

// Moldura de toda tela com a barra de abas. "wide" abre espaço para duas colunas no computador.
export function Page({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <main
      className={cn(
        "mx-auto flex w-full max-w-lg min-w-0 flex-1 flex-col gap-8 px-4 py-9 lg:mx-0 lg:px-14 lg:py-10",
        wide ? "lg:max-w-260" : "lg:max-w-158",
      )}
    >
      {children}
    </main>
  );
}

// Duas colunas no computador, uma embaixo da outra no celular.
export function Columns({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-16">
      <div className="min-w-0 space-y-10">{children}</div>
      <div className="min-w-0 space-y-10">{aside}</div>
    </div>
  );
}
