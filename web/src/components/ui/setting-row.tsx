import Link from "next/link";
import type { ReactNode } from "react";

// Linha inteira tocável de uma lista de ajustes. A seta diz que abre outra tela; a saída, que encerra.
const ROW = "group flex min-h-14 w-full items-center gap-3 border-b border-line py-3 text-left transition hover:bg-surface active:bg-surface-inset";

const ICON = {
  open: "M9 5.5l6.5 6.5L9 18.5",
  leave: "M10 4.5H5.5v15H10M10.5 12h9.5M16.5 8.5L20 12l-3.5 3.5",
};

function Content({ name, icon, children }: { name: string; icon: keyof typeof ICON; children?: ReactNode }) {
  return (
    <>
      <span className="min-w-0 flex-1 wrap-anywhere text-body-strong">{name}</span>
      {children && <span className="shrink-0 text-ink-muted tabular-nums">{children}</span>}
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-5 shrink-0 fill-none stroke-primary-text transition group-hover:translate-x-0.5"
      >
        <path d={ICON[icon]} />
      </svg>
    </>
  );
}

export function SettingLink({ href, name, children }: { href: string; name: string; children?: ReactNode }) {
  return (
    <Link href={href} className={ROW}>
      <Content name={name} icon="open">
        {children}
      </Content>
    </Link>
  );
}

export function LeaveRow({ name }: { name: string }) {
  return (
    <button type="submit" className={ROW}>
      <Content name={name} icon="leave" />
    </button>
  );
}
