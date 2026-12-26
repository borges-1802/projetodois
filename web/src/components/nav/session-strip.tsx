"use client";

import Link from "next/link";
import { useElapsed, useSince } from "@/components/timer/use-elapsed";
import { cn } from "@/lib/cn";
import { subjectColor } from "@/lib/subjects/colors";
import type { OpenStrip } from "@/lib/timer/load";
import { formatRemaining, pomodoroPhase } from "@/lib/timer/pomodoro";
import { formatClock } from "@/lib/timer/time";

const HOUR = 3_600_000;
const AROUND = 2 * Math.PI * 11;

// A sessão aberta, em qualquer aba: o mesmo tempo do Hoje, e o caminho de volta.
export function SessionStrip({ session }: { session: OpenStrip }) {
  const { paused, pomodoro } = session;
  const elapsed = useElapsed(session);
  const since = useSince(session.serverNow, paused && pomodoro !== null);
  const phase = pomodoro && pomodoroPhase({ ...pomodoro, paused, elapsedMs: elapsed, pausedForMs: session.pausedForMs + since });
  const resting = phase?.phase === "break";

  const time = phase ? formatRemaining(phase.remainingMs) : formatClock(elapsed);
  const done = phase ? 1 - phase.remainingMs / (resting ? pomodoro!.breakMs : pomodoro!.focusMs) : (elapsed % HOUR) / HOUR;
  const state = resting ? "Pausa" : paused ? "Em pausa" : null;

  return (
    <Link href="/hoje" className="flex min-h-12 items-center gap-3">
      <svg aria-hidden viewBox="0 0 28 28" strokeWidth="3" className="size-7 shrink-0 fill-none">
        <circle cx="14" cy="14" r="11" className="stroke-line" />
        <circle
          cx="14"
          cy="14"
          r="11"
          strokeDasharray={`${(AROUND * done).toFixed(1)} ${AROUND.toFixed(1)}`}
          transform="rotate(-90 14 14)"
          className={resting ? "stroke-success-text" : subjectColor(session.subjectColor).stroke}
        />
      </svg>
      <span className="min-w-0 flex-1 truncate text-label leading-normal">
        <span className="sr-only">Sessão aberta: </span>
        {session.subjectName}
      </span>
      {state && <span className="shrink-0 text-caption text-ink-muted">{state}</span>}
      <span className={cn("shrink-0 text-body-strong tabular-nums", paused && "text-ink-muted")}>{time}</span>
    </Link>
  );
}
