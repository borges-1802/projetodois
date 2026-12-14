import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "style"> & {
  children: string;
  selected?: boolean;
};

export function Chip({ children, selected = false, type = "button", ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      {...rest}
      className={cn(
        "inline-flex min-h-11 items-center rounded-pill border px-4 text-label transition disabled:opacity-50",
        selected
          ? "border-primary-text bg-surface-inset text-primary-text"
          : "border-line-strong text-ink-muted hover:bg-surface-inset",
      )}
    >
      {children}
    </button>
  );
}
