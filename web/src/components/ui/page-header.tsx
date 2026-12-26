import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

export type LinkTo = { href: string; label: string };

export function BackLink({ href, label }: LinkTo) {
  return (
    <Link href={href} className="-mt-3 -mb-1 inline-flex min-h-11 max-w-full items-center gap-1.5 text-label text-primary-text hover:text-ink">
      <svg aria-hidden viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4.5 shrink-0 fill-none stroke-current">
        <path d="M15 5l-7 7 7 7" />
      </svg>
      <span className="truncate">{label}</span>
    </Link>
  );
}

export function PageHeader({
  title,
  back,
  side,
  aside,
  titleRef,
  big = false,
}: {
  title: ReactNode;
  // para onde a tela volta, acima do título
  back?: LinkTo;
  // link discreto ao lado do título: "Cancelar", "Editar"
  side?: LinkTo;
  aside?: ReactNode;
  // para levar o foco ao título quando a tela muda sem trocar de página
  titleRef?: Ref<HTMLHeadingElement>;
  // só a saudação do Hoje
  big?: boolean;
}) {
  return (
    <header>
      {back && <BackLink {...back} />}
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={cn("min-w-0 wrap-anywhere font-display outline-none!", big ? "text-title-lg" : "text-title")}>
          {title}
        </h1>
        {side && (
          <Link href={side.href} className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end text-label text-ink-muted hover:text-ink">
            {side.label}
          </Link>
        )}
        {aside}
      </div>
    </header>
  );
}
