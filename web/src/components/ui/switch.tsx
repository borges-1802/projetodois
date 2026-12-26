"use client";

import { cn } from "@/lib/cn";

type SwitchProps = {
  label: string;
  description?: string;
  checked: boolean;
  // a palavra ao lado diz o estado sem depender da cor
  words: { on: string; off: string };
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
};

export function Switch({ label, description, checked, words, onCheckedChange, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-4 text-left disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="min-w-0">
        <span className="block text-body-strong">{label}</span>
        {description && <span className="block text-caption text-ink-muted">{description}</span>}
      </span>
      <span aria-hidden className="flex shrink-0 items-center gap-3">
        <span className={cn("text-caption", !checked && "text-ink-muted")}>{checked ? words.on : words.off}</span>
        <span className={cn("flex h-6 w-11 items-center rounded-pill transition", checked ? "bg-primary" : "bg-line-strong")}>
          <span className={cn("size-4.5 rounded-pill bg-on-primary transition", checked ? "translate-x-5.75" : "translate-x-0.75")} />
        </span>
      </span>
    </button>
  );
}
