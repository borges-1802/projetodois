import { describe, expect, it } from "vitest";
import { archiveSchema, editSchema, historyMessage, HISTORY_ERROR } from "@/lib/history/schema";
import { addDays, dayRange, formatDuration, formatTime, isDay, pauseMinutes } from "@/lib/history/time";

// UC24: dias, durações e validação do histórico, sem banco.

describe("UC24: dias no fuso da pessoa", () => {
  it("o dia de São Paulo começa às 3h UTC", () => {
    expect(dayRange("2027-03-01", "America/Sao_Paulo")).toEqual({
      from: "2027-03-01T03:00:00.000Z",
      to: "2027-03-02T03:00:00.000Z",
    });
    expect(formatTime("2027-03-02T02:30:00Z", "America/Sao_Paulo")).toBe("23:30");
  });

  it("o dia da mudança de horário tem 23 h", () => {
    const range = dayRange("2027-03-28", "Europe/Lisbon");
    expect(Date.parse(range.to) - Date.parse(range.from)).toBe(23 * 3_600_000);
  });

  it("soma dias atravessando mês e ano", () => {
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });

  it.each(["2027-02-31", "ontem", "2027-3-1", "", "2027-01-01T00:00"])("recusa o dia %s", (value) => {
    expect(isDay(value)).toBe(false);
  });

  it("aceita um dia real", () => {
    expect(isDay("2028-02-29")).toBe(true);
  });
});

describe("UC24: durações", () => {
  it("menos de um minuto não vira 0 min", () => {
    expect(formatDuration(59_000)).toBe("menos de 1 min");
    expect(formatDuration(90 * 60_000)).toBe("1 h 30");
  });

  it("pausa é o que sobra entre o intervalo e o tempo ativo, nunca negativa", () => {
    expect(pauseMinutes("2027-03-01T10:00:00Z", "2027-03-01T11:00:00Z", 45 * 60_000)).toBe(15);
    expect(pauseMinutes("2027-03-01T10:00:00Z", "2027-03-01T11:00:00Z", 61 * 60_000)).toBe(0);
  });
});

describe("UC24: validação da edição", () => {
  const id = "3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f";
  const valid = { id, subject_id: id, start_local: "2027-03-01T10:00", end_local: "2027-03-01T11:00", pause_minutes: "15" };

  it("aceita o formulário completo e converte a pausa em número", () => {
    const parsed = editSchema.safeParse(valid);
    expect(parsed.success && parsed.data.pause_minutes).toBe(15);
  });

  it.each([
    { pause_minutes: "-1" },
    { pause_minutes: "1e2" },
    { pause_minutes: "" },
    { pause_minutes: null },
    { start_local: "infinity" },
    { end_local: "2027-03-01" },
    { subject_id: "x" },
    { id: null },
  ])("recusa %o", (change) => {
    expect(editSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });

  it("arquivar só aceita 0 ou 1", () => {
    expect(archiveSchema.safeParse({ id, archived: "1" }).success).toBe(true);
    expect(archiveSchema.safeParse({ id, archived: "true" }).success).toBe(false);
  });

  it("traduz as respostas do banco", () => {
    expect(historyMessage("ok")).toBeNull();
    expect(historyMessage("overlap")?.title).toBe("Este horário já tem uma sessão");
    for (const unknown of ["toString", "", null]) expect(historyMessage(unknown)).toBe(HISTORY_ERROR);
  });
});
