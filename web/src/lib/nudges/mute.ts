// UC06 (#55): até quando os toques ficam silenciados.

import { addDays } from "@/lib/history/time";
import { fromLocalInput, toLocalInput } from "@/lib/timer/time";

export const MUTE_OPTIONS = ["hour", "tomorrow", "forever"] as const;
export type MuteOption = (typeof MUTE_OPTIONS)[number];

const WAKE_UP = "08:00"; // "até amanhã" vai até as 8h, para não acabar à meia-noite

export function muteUntil(option: MuteOption, now: Date, timeZone: string): string {
  if (option === "forever") return "infinity";
  const inOneHour = new Date(now.getTime() + 60 * 60_000).toISOString();
  if (option === "hour") return inOneHour;
  const local = toLocalInput(now.getTime(), timeZone);
  const today = local.slice(0, 10);
  // de madrugada, "amanhã" é a manhã que vem, não a do dia seguinte
  const day = local.slice(11) < "05:00" ? today : addDays(today, 1);
  return fromLocalInput(`${day}T${WAKE_UP}`, timeZone)?.toISOString() ?? inOneHour;
}

export function isMuted(mutedUntil: string | null | undefined, now = Date.now()): boolean {
  if (!mutedUntil) return false;
  return mutedUntil === "infinity" || Date.parse(mutedUntil) > now;
}

// "Até 14:30", "Até amanhã às 08:00" ou "Até você desligar".
export function describeMute(mutedUntil: string, now: Date, timeZone: string): string {
  if (mutedUntil === "infinity") return "até você desligar";
  const until = toLocalInput(Date.parse(mutedUntil), timeZone);
  const sameDay = until.slice(0, 10) === toLocalInput(now.getTime(), timeZone).slice(0, 10);
  return sameDay ? `até ${until.slice(11)}` : `até amanhã às ${until.slice(11)}`;
}
