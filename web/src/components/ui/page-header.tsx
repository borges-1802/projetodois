import Link from "next/link";

export function PageHeader({ title, href = "/", link = "Início" }: { title: string; href?: string; link?: string }) {
  return (
    <header className="flex items-center justify-between gap-4">
      <h1 className="font-display text-title">{title}</h1>
      <Link href={href} className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end text-label text-ink-muted hover:text-ink">
        {link}
      </Link>
    </header>
  );
}
