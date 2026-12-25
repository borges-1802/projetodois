import { describe, expect, it } from "vitest";
import { resultMessage, startSchema, TIMER_ERROR, transitionSchema } from "@/lib/timer/schema";
import { elapsedMs, formatClock, fromLocalInput, sessionAlerts, toLocalInput } from "@/lib/timer/time";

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
    expect(resultMessage("already_open")?.title).toBe("Você já tem uma sessão aberta");
    expect(resultMessage("stale")?.title).toBe("A sessão tinha mudado");
    for (const unknown of ["", "toString", "__proto__", null, 1]) expect(resultMessage(unknown)).toBe(TIMER_ERROR);
  });
});

describe("UC04: avisos de sessão esquecida (#36)", () => {
  const HOUR = 3_600_000;
  const base = { paused: false, activeMs: 0, pausedForMs: 0, ageMs: 0 };

  it("6 h exatas não avisam; passando disso, avisa", () => {
    expect(sessionAlerts({ ...base, activeMs: 6 * HOUR }).longRunning).toBe(false);
    expect(sessionAlerts({ ...base, activeMs: 6 * HOUR + 1 }).longRunning).toBe(true);
  });

  it("pausada avisa pelo tempo de pausa, não pelo tempo ativo", () => {
    expect(sessionAlerts({ ...base, paused: true, activeMs: 10 * HOUR })).toMatchObject({ longRunning: false, longPaused: false });
    expect(sessionAlerts({ ...base, paused: true, pausedForMs: 7 * HOUR }).longPaused).toBe(true);
  });

  it("a confirmação conta desde o início e só depois de 12 h", () => {
    expect(sessionAlerts({ ...base, ageMs: 12 * HOUR }).needsConfirmation).toBe(false);
    expect(sessionAlerts({ ...base, ageMs: 12 * HOUR + 1 }).needsConfirmation).toBe(true);
  });
});

describe("UC04: horário informado no fuso da pessoa (#36)", () => {
  it("vai e volta em São Paulo, inclusive na virada do dia", () => {
    const instant = Date.parse("2027-03-02T02:30:00Z");
    expect(toLocalInput(instant, "America/Sao_Paulo")).toBe("2027-03-01T23:30");
    expect(fromLocalInput("2027-03-01T23:30", "America/Sao_Paulo")?.getTime()).toBe(instant);
    expect(fromLocalInput("2027-03-01T23:30", "Europe/Lisbon")?.toISOString()).toBe("2027-03-01T23:30:00.000Z");
  });

  it.each(["", "amanhã", "2027-03-01", "2027-02-31T10:00", "2027-13-01T10:00", "2027-03-01T25:00"])("recusa %s", (value) => {
    expect(fromLocalInput(value, "America/Sao_Paulo")).toBeNull();
  });

  it("fuso desconhecido cai em São Paulo em vez de derrubar a tela", () => {
    const instant = Date.parse("2027-03-02T02:30:00Z");
    expect(toLocalInput(instant, "Factory/Nada")).toBe("2027-03-01T23:30");
    expect(fromLocalInput("2027-03-01T23:30", "Factory/Nada")?.getTime()).toBe(instant);
  });

  it("recusa a hora pulada pelo horário de verão", () => {
    expect(fromLocalInput("2027-03-28T01:30", "Europe/Lisbon")).toBeNull();
  });

  it("a ação aceita fim e confirmação só no formato esperado", () => {
    const id = "3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f";
    const stop = { session_id: id, operation: "stop" };
    expect(transitionSchema.safeParse({ ...stop, end_local: "2027-03-01T10:00", confirmed: "1" }).success).toBe(true);
    expect(transitionSchema.safeParse({ ...stop, end_local: null, confirmed: null }).success).toBe(true);
    expect(transitionSchema.safeParse({ ...stop, end_local: "infinity" }).success).toBe(false);
    expect(transitionSchema.safeParse({ ...stop, confirmed: "true" }).success).toBe(false);
  });
});
