import { cn } from "@/lib/cn";

export type Status = "studying" | "paused" | "offline" | "unavailable";

const STATUS: Record<Status, { label: string; text: string; tint: string; dot: string }> = {
  studying: { label: "Estudando", text: "text-success-text", tint: "bg-success-tint", dot: "bg-success-text" },
  paused: { label: "Em pausa", text: "text-warning-text", tint: "bg-warning-tint", dot: "bg-warning-text" },
  offline: { label: "Offline", text: "text-ink-muted", tint: "bg-surface-inset", dot: "bg-ink-muted" },
  unavailable: {
    label: "Indisponível",
    text: "text-ink-muted",
    tint: "border border-line",
    dot: "border border-ink-muted",
  },
};

export function StatusPill({ status, onTint = false }: { status: Status; onTint?: boolean }) {
  const { label, text, tint, dot } = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-pill px-3 py-1 text-label",
        text,
        onTint ? cn("bg-surface-page", status === "unavailable" && "border border-line") : tint,
      )}
    >
      <span aria-hidden className={cn("size-2 rounded-pill", dot)} />
      {label}
    </span>
  );
}
