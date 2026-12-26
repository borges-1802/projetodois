import Link from "next/link";
import type { Ref } from "react";

export function PageHeader({
  title,
  href = "/",
  link = "Início",
  titleRef,
}: {
  title: string;
  href?: string;
  link?: string;
  // para levar o foco ao título quando a tela muda sem trocar de página
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex items-center justify-between gap-4">
      <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="min-w-0 wrap-anywhere font-display text-title outline-none!">{title}</h1>
      <Link href={href} className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end text-label text-ink-muted hover:text-ink">
        {link}
      </Link>
    </header>
  );
}
