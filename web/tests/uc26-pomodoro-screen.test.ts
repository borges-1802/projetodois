import { describe, expect, it } from "vitest";
import { focusTargetMs, formatRemaining, pomodoroPhase } from "@/lib/timer/pomodoro";
import { INVALID_POMODORO, pomodoroSchema, startSchema } from "@/lib/timer/schema";
import { elapsedMs } from "@/lib/timer/time";

const MIN = 60_000;
const at = (time: string) => `2027-03-01T${time}.000Z`;
const base = { focusMs: 25 * MIN, breakMs: 5 * MIN, targetMs: 25 * MIN, pausedForMs: 0 };

describe("UC26: contagem do pomodoro na tela", () => {
  it("para no fim do bloco", () => {
    const session = { active_ms: 0, last_resumed_at: at("10:00:00"), paused_at: null, focus_ms: 25 * MIN };
    expect(elapsedMs(session, at("11:00:00"))).toBe(25 * MIN);
    expect(focusTargetMs(35 * MIN, 25 * MIN)).toBe(50 * MIN);
  });

  it("separa foco, pausa do pomodoro e pausa manual", () => {
    expect(pomodoroPhase({ ...base, paused: false, elapsedMs: 10 * MIN })).toEqual({ phase: "focus", remainingMs: 15 * MIN });
    expect(pomodoroPhase({ ...base, paused: true, elapsedMs: 10 * MIN })).toEqual({ phase: "focus", remainingMs: 15 * MIN });
    expect(pomodoroPhase({ ...base, paused: true, elapsedMs: 25 * MIN, pausedForMs: 2 * MIN })).toEqual({ phase: "break", remainingMs: 3 * MIN });
    expect(pomodoroPhase({ ...base, paused: true, elapsedMs: 25 * MIN, pausedForMs: 9 * MIN })).toEqual({ phase: "break", remainingMs: 0 });
  });

  it("mostra o que falta em minutos e segundos", () => {
    expect(formatRemaining(25 * MIN)).toBe("25:00");
    expect(formatRemaining(999)).toBe("00:01");
    expect(formatRemaining(0)).toBe("00:00");
  });

  it("valida os tempos e a escolha do modo", () => {
    expect(pomodoroSchema.parse({ focus: "50", rest: "10" })).toEqual({ focus: 50, rest: 10 });
    for (const input of [{ focus: "", rest: "5" }, { focus: "121", rest: "5" }, { focus: "25", rest: "61" }, { focus: "2.5", rest: "5" }]) {
      expect(pomodoroSchema.safeParse(input).success, INVALID_POMODORO).toBe(false);
    }
    const id = "3f1c2b8a-9d4e-4f6a-8b2c-1a2b3c4d5e6f";
    expect(startSchema.parse({ subject_id: id, pomodoro: null }).pomodoro).toBeNull();
    expect(startSchema.parse({ subject_id: id, pomodoro: "1" }).pomodoro).toBe("1");
  });
});
