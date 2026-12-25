import { focusTargetMs } from "./pomodoro";

export type OpenSessionTimes = {
  last_resumed_at: string;
  active_ms: number;
  paused_at: string | null;
  // nulo ou ausente = cronômetro livre
  focus_ms?: number | null;
};

export function elapsedMs(session: OpenSessionTimes, nowIso: string): number {
  const end = Date.parse(session.paused_at ?? nowIso);
  const current = end - Date.parse(session.last_resumed_at);
  const total = session.active_ms + Math.max(0, current);
  // no pomodoro a contagem para no fim do bloco, como no banco
  if (!session.focus_ms || session.paused_at) return total;
  return Math.min(total, focusTargetMs(session.active_ms, session.focus_ms));
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

const HOUR = 3_600_000;
export const LONG_SESSION_MS = 6 * HOUR;
export const CONFIRM_AFTER_MS = 12 * HOUR;

// Avisos de sessão esquecida. A confirmação de 12 h também é exigida pelo banco; aqui só muda a tela.
export function sessionAlerts(s: { paused: boolean; activeMs: number; pausedForMs: number; ageMs: number }) {
  return {
    longRunning: !s.paused && s.activeMs > LONG_SESSION_MS,
    longPaused: s.paused && s.pausedForMs > LONG_SESSION_MS,
    needsConfirmation: s.ageMs > CONFIRM_AFTER_MS,
  };
}

// Fuso que o navegador não reconhece cai em São Paulo, como em todayIn: a tela não pode cair por causa disso.
function knownZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone });
    return timeZone;
  } catch {
    return "America/Sao_Paulo";
  }
}

// Data e hora de parede no fuso da pessoa, no formato do campo datetime-local ("2027-03-01T14:30").
export function toLocalInput(instantMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: knownZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instantMs);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

// Caminho inverso: hora de parede no fuso -> instante. Devolve null para texto fora do formato ou para uma
// hora que não existe (31/02, ou o intervalo pulado pelo horário de verão).
export function fromLocalInput(value: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wall = Date.parse(`${value}:00Z`);
  if (Number.isNaN(wall)) return null;
  const offsetAt = (instant: number) => Date.parse(`${toLocalInput(instant, timeZone)}:00Z`) - instant;
  const guess = wall - offsetAt(wall);
  const instant = wall - offsetAt(guess);
  return toLocalInput(instant, timeZone) === value ? new Date(instant) : null;
}
