import { describe, expect, it } from "vitest";
import { resultMessage, startSchema, TIMER_ERROR, transitionSchema } from "@/lib/timer/schema";
import { elapsedMs, formatClock } from "@/lib/timer/time";

// UC04 (#35): contas e validação do cronômetro, sem banco.

const at = (time: string) => `2027-03-01T${time}Z`;

describe("UC04: tempo ativo", () => {
  it("rodando: soma os intervalos fechados com o atual até agora", () => {
    expect(elapsedMs({ active_ms: 60_000, last_resumed_at: at("10:00:00"), paused_at: null }, at("10:00:30"))).toBe(90_000);
  });

  it("pausada: o intervalo atual termina na pausa, não agora", () => {
    expect(elapsedMs({ active_ms: 0, last_resumed_at: at("10:00:00"), paused_at: at("10:05:00") }, at("18:00:00"))).toBe(300_000);
  });

  it("nunca desconta se o horário atual vier antes da retomada", () => {
    expect(elapsedMs({ active_ms: 5_000, last_resumed_at: at("10:00:10"), paused_at: null }, at("10:00:00"))).toBe(5_000);
  });

  it.each([
    [0, "00:00:00"],
    [999, "00:00:00"],
    [3_661_000, "01:01:01"],
    [100 * 3_600_000, "100:00:00"],
    [-5_000, "00:00:00"],
  ])("formata %i ms como %s", (ms, text) => {
    expect(formatClock(ms)).toBe(text);
  });
});

describe("UC04: validação das ações", () => {
  const id = "3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f";

  it("aceita ids em uuid e só as três operações", () => {
    expect(startSchema.safeParse({ subject_id: id }).success).toBe(true);
    for (const operation of ["pause", "resume", "stop"]) {
      expect(transitionSchema.safeParse({ session_id: id, operation }).success).toBe(true);
    }
  });

  it.each([
    [{ session_id: id, operation: "start" }],
    [{ session_id: id, operation: "delete" }],
    [{ session_id: "1", operation: "stop" }],
    [{ session_id: id, operation: null }],
    [{ session_id: null, operation: "stop" }],
  ])("recusa %o", (input) => {
    expect(transitionSchema.safeParse(input).success).toBe(false);
  });

  it("recusa matéria ausente ou que não é uuid", () => {
    expect(startSchema.safeParse({ subject_id: null }).success).toBe(false);
    expect(startSchema.safeParse({ subject_id: "<script>" }).success).toBe(false);
  });

  it("traduz as respostas do banco; o desconhecido vira erro genérico", () => {
    expect(resultMessage("ok")).toBeNull();
    expect(resultMessage("already_open")).toBe("Você já tem uma sessão em andamento.");
    expect(resultMessage("stale")).toContain("mudou em outro lugar");
    for (const unknown of ["", "toString", "__proto__", null, 1]) expect(resultMessage(unknown)).toBe(TIMER_ERROR);
  });
});
