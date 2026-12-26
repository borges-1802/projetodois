import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type NavIconName = "today" | "subjects" | "together" | "me";

// "body" é a parte que se preenche na aba atual.
const SHAPE: Record<NavIconName, { body: ReactNode; lines?: ReactNode }> = {
  today: {
    body: <rect x="3.5" y="5" width="17" height="15.5" rx="3" />,
    lines: (
      <>
        <path d="M3.5 10h17M8 2.75V6.5M16 2.75V6.5" />
        <circle cx="12" cy="15.25" r="1.25" className="fill-current stroke-none" />
      </>
    ),
  },
  subjects: {
    body: <path d="M12 6.5C10 4.75 7 4.25 3 4.5v13.5c4-.25 7 .25 9 2 2-1.75 5-2.25 9-2V4.5c-4-.25-7 .25-9 2z" />,
    lines: <path d="M12 6.5V20" />,
  },
  together: {
    body: (
      <>
        <circle cx="8.5" cy="8" r="3.5" />
        <path d="M2.5 19.5c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5z" />
      </>
    ),
    lines: <path d="M15 4.75a3.5 3.5 0 0 1 0 6.5M17.25 14.25c2.6.6 4.25 2.5 4.25 5.25" />,
  },
  me: {
    body: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20c0-4 3-6.25 7.5-6.25S19.5 16 19.5 20z" />
      </>
    ),
  },
};

export function NavIcon({ name, current }: { name: NavIconName; current: boolean }) {
  const { body, lines } = SHAPE[name];
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-6.5 shrink-0 fill-none stroke-current"
    >
      <g className={cn(current && "fill-primary")}>{body}</g>
      {lines}
    </svg>
  );
}
