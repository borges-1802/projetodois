"use client";

import { cn } from "@/lib/cn";

type SwitchProps = {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
};

export function Switch({ label, checked, onCheckedChange, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="flex min-h-11 w-full items-center justify-between gap-4 text-left text-body text-ink disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span>{label}</span>
      <span
        aria-hidden
        className={cn(
          "inline-flex h-7 w-12 shrink-0 items-center rounded-pill border transition",
          checked ? "border-primary-text bg-primary-text" : "border-line-strong bg-surface-inset",
        )}
      >
        <span
          className={cn(
            "size-5 rounded-pill transition",
            checked ? "translate-x-6 bg-surface-page" : "translate-x-1 bg-ink-muted",
          )}
        />
      </span>
    </button>
  );
}
