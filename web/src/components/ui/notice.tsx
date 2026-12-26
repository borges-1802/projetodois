import type { ReactNode } from "react";
import type { NoticeMessage } from "@/lib/forms/notice";

const MARK = {
  className: "fill-none stroke-surface-page",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const TONE: Record<NoticeMessage["tone"], { box: string; icon: ReactNode }> = {
  danger: {
    box: "bg-notice-danger",
    icon: (
      <>
        <circle cx="10" cy="10" r="9" className="fill-danger-text" />
        <path {...MARK} d="M10 5.5v5M10 14.2v.1" />
      </>
    ),
  },
  warning: {
    box: "bg-notice-warning",
    icon: (
      <>
        <path className="fill-warning-text stroke-warning-text" strokeWidth={2} strokeLinejoin="round" d="M10 2.5L18.5 17.5H1.5Z" />
        <path {...MARK} d="M10 7.5v4M10 14.8v.1" />
      </>
    ),
  },
  success: {
    box: "bg-notice-success",
    icon: (
      <>
        <circle cx="10" cy="10" r="9" className="fill-success-text" />
        <path {...MARK} d="M6.2 10.3l2.6 2.6 5-5.4" />
      </>
    ),
  },
};

export function Notice({ message, role, children }: { message: NoticeMessage; role?: "alert" | "status"; children?: ReactNode }) {
  const { box, icon } = TONE[message.tone];
  return (
    <div role={role ?? (message.tone === "success" ? "status" : "alert")} className={`flex items-start gap-3 rounded-md px-4 py-3 ${box}`}>
      <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0">
        {icon}
      </svg>
      <div className="min-w-0 space-y-0.5">
        <p className="text-body font-semibold text-ink">{message.title}</p>
        {message.detail && <p className="text-caption text-ink/85">{message.detail}</p>}
        {children}
      </div>
    </div>
  );
}
