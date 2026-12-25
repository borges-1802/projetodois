import type { ReactNode } from "react";

const TONE = {
  danger: "bg-danger-tint text-danger-text",
  warning: "bg-warning-tint text-warning-text",
};

export function Notice({ tone = "danger", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return (
    <p role="alert" className={`rounded-md px-4 py-3 text-body ${TONE[tone]}`}>
      {children}
    </p>
  );
}
