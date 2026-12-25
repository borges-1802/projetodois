export type Pomodoro = { focusMs: number; breakMs: number };

// Total de tempo ativo em que o bloco de foco atual termina. storedActiveMs é o active_ms gravado: cada bloco
// completo soma exatamente focusMs, então o resto é o que já foi feito do bloco atual.
export function focusTargetMs(storedActiveMs: number, focusMs: number): number {
  return storedActiveMs - (storedActiveMs % focusMs) + focusMs;
}

export function pomodoroPhase(s: {
  focusMs: number;
  breakMs: number;
  paused: boolean;
  elapsedMs: number;
  targetMs: number;
  pausedForMs: number;
}): { phase: "focus" | "break"; remainingMs: number } {
  // pausada exatamente no fim de um bloco = pausa do pomodoro; no meio do bloco = pausa manual
  if (s.paused && s.elapsedMs > 0 && s.elapsedMs % s.focusMs === 0) {
    return { phase: "break", remainingMs: Math.max(0, s.breakMs - s.pausedForMs) };
  }
  return { phase: "focus", remainingMs: Math.max(0, s.targetMs - s.elapsedMs) };
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(total / 60), total % 60].map((n) => String(n).padStart(2, "0")).join(":");
}
