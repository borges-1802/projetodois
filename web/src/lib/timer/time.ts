export type OpenSessionTimes = {
  last_resumed_at: string;
  active_ms: number;
  paused_at: string | null;
};

export function elapsedMs(session: OpenSessionTimes, nowIso: string): number {
  const end = Date.parse(session.paused_at ?? nowIso);
  const current = end - Date.parse(session.last_resumed_at);
  return session.active_ms + Math.max(0, current);
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
