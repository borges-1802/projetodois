// UC24: dias e durações do histórico, sempre no fuso da pessoa.

import { formatMinutes } from "@/lib/subjects/format";
import { fromLocalInput, toLocalInput } from "@/lib/timer/time";

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(day: string, amount: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

// Começo do dia como instante. Onde o horário de verão pula a meia-noite, o dia começa à 1h.
function startOfDay(day: string, timeZone: string): Date {
  return fromLocalInput(`${day}T00:00`, timeZone) ?? fromLocalInput(`${day}T01:00`, timeZone) ?? new Date(`${day}T03:00:00Z`);
}

// Intervalo [from, to) do dia. A sessão pertence ao dia em que começou.
export function dayRange(day: string, timeZone: string): { from: string; to: string } {
  return { from: startOfDay(day, timeZone).toISOString(), to: startOfDay(addDays(day, 1), timeZone).toISOString() };
}

// "14:30" no fuso da pessoa.
export function formatTime(iso: string, timeZone: string): string {
  return toLocalInput(Date.parse(iso), timeZone).slice(11);
}

export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? "menos de 1 min" : formatMinutes(minutes);
}

export function pauseMinutes(startedAt: string, endedAt: string, activeMs: number): number {
  return Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt) - activeMs) / 60_000));
}
