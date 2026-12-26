import type { ReactNode } from "react";

export type NavIconName = "today" | "subjects" | "together";

const SHAPE: Record<NavIconName, ReactNode> = {
  today: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 2.75V6.5M16 2.75V6.5" />
      <circle cx="12" cy="15.25" r="1.25" className="fill-current stroke-none" />
    </>
  ),
  subjects: (
    <path d="M12 6.5C10 4.75 7 4.25 3 4.5v13.5c4-.25 7 .25 9 2 2-1.75 5-2.25 9-2V4.5c-4-.25-7 .25-9 2zM12 6.5V20" />
  ),
  together: (
    <>
      <circle cx="8.5" cy="8" r="3.5" />
      <path d="M2.5 19.5c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5zM15 4.75a3.5 3.5 0 0 1 0 6.5M17.25 14.25c2.6.6 4.25 2.5 4.25 5.25" />
    </>
  ),
};

export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-6.5 shrink-0 fill-none stroke-current"
    >
      {SHAPE[name]}
    </svg>
  );
}
