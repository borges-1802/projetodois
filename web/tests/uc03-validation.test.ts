import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { subjectColor, SUBJECT_COLORS } from "../src/lib/subjects/colors";
import { formatDateBr, formatMinutes, minutesToHoursField, orderSemesters, todayIn } from "../src/lib/subjects/format";
import { parseSemester, parseSubject } from "../src/lib/subjects/schema";
import { SubjectIndex, SubjectMargin } from "../src/components/subjects/subject-list";
import type { SubjectRow } from "../src/lib/subjects/load";
import { readView } from "../src/lib/views";

const UUID = "3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b";

describe("UC03: validação de semestre (#30)", () => {
  const ok = { name: "2027.1", starts_on: "2027-02-01", ends_on: "2027-06-30" };

  it("aceita semestre válido e apara o nome", () => {
    expect(parseSemester({ ...ok, name: "  2027.1  " })).toEqual({ ok: true, data: ok });
  });

  it("aceita início e fim no mesmo dia", () => {
    expect(parseSemester({ ...ok, ends_on: ok.starts_on }).ok).toBe(true);
  });

  it("recusa fim antes do início", () => {
    const r = parseSemester({ ...ok, ends_on: "2027-01-31" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.ends_on).toBeTruthy();
  });

  it.each(["", "   ", "a".repeat(61), "ab\u0007c"])("recusa nome inválido %j", (name) => {
    const r = parseSemester({ ...ok, name });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.name).toBeTruthy();
  });

  it.each(["", "31/02/2027", "2027-02-30", "1999-12-31", "2101-01-01", "abc", "2027-2-1"])("recusa data inválida %j", (starts_on) => {
    expect(parseSemester({ ...ok, starts_on }).ok).toBe(false);
  });
});

describe("UC03: validação de matéria (#30)", () => {
  const ok = { semester_id: UUID, name: "Álgebra linear", color: "#7dd3fc", weekly_goal_hours: "6", teacher: "Prof. Souza" };

  it("converte horas em minutos e aceita vírgula", () => {
    const six = parseSubject(ok);
    expect(six.ok && six.data.weekly_goal_minutes).toBe(360);
    const half = parseSubject({ ...ok, weekly_goal_hours: "1,5" });
    expect(half.ok && half.data.weekly_goal_minutes).toBe(90);
    const zero = parseSubject({ ...ok, weekly_goal_hours: "0" });
    expect(zero.ok && zero.data.weekly_goal_minutes).toBe(0);
  });

  it("meta e professor vazios viram nulos", () => {
    const r = parseSubject({ ...ok, weekly_goal_hours: "  ", teacher: " " });
    expect(r.ok && r.data.weekly_goal_minutes).toBeNull();
    expect(r.ok && r.data.teacher).toBeNull();
  });

  it.each(["-1", "-0,5", "169", "abc", "1e3x", "NaN", "0x10", "1e2", "Infinity", "1,555", "1,"])("recusa meta %j", (weekly_goal_hours) => {
    const r = parseSubject({ ...ok, weekly_goal_hours });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.weekly_goal_hours).toBeTruthy();
  });

  it.each(["red", "#fff", "#ABCDEF", "#123456", "", "url(x)", "#7dd3fc "])("recusa cor fora da paleta %j", (color) => {
    const r = parseSubject({ ...ok, color });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.color).toBeTruthy();
  });

  it.each(["", "not-a-uuid", "123"])("recusa semestre inválido %j", (semester_id) => {
    expect(parseSubject({ ...ok, semester_id }).ok).toBe(false);
  });

  it("recusa nome vazio, grande ou com caractere de controle, e professor grande", () => {
    for (const name of ["", "   ", "a".repeat(81), "x\u0000y"]) expect(parseSubject({ ...ok, name }).ok).toBe(false);
    expect(parseSubject({ ...ok, teacher: "p".repeat(81) }).ok).toBe(false);
  });

  it("ignora campos extras: o dono nunca vem do formulário", () => {
    const r = parseSubject({ ...ok, user_id: UUID } as Record<string, string>);
    expect(r.ok && Object.keys(r.data).sort()).toEqual(["color", "name", "semester_id", "teacher", "weekly_goal_minutes"]);
  });
});

describe("UC03: formatação e ordem (#29)", () => {
  it("formata minutos", () => {
    expect(formatMinutes(0)).toBe("0 min");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(360)).toBe("6 h");
    expect(formatMinutes(90)).toBe("1 h 30");
    expect(minutesToHoursField(null)).toBe("");
    expect(minutesToHoursField(90)).toBe("1,5");
    expect(minutesToHoursField(360)).toBe("6");
  });

  it("formata data sem mudar o dia", () => {
    expect(formatDateBr("2027-02-01")).toBe("01/02/2027");
  });

  it("hoje respeita o fuso e cai em São Paulo se o fuso for inválido", () => {
    const now = new Date("2027-03-01T01:30:00Z");
    expect(todayIn("America/Sao_Paulo", now)).toBe("2027-02-28");
    expect(todayIn("Asia/Tokyo", now)).toBe("2027-03-01");
    expect(todayIn("Fuso/Invalido", now)).toBe("2027-02-28");
  });

  it("semestre atual primeiro, depois os mais recentes; arquivados só se pedidos", () => {
    const s = (id: string, starts_on: string, ends_on: string, archived_at: string | null = null) => ({ id, starts_on, ends_on, archived_at });
    const list = [s("a", "2026-02-01", "2026-06-30"), s("b", "2027-02-01", "2027-06-30"), s("c", "2026-08-01", "2026-12-20"), s("d", "2025-02-01", "2025-06-30", "2025-07-01")];
    expect(orderSemesters(list, "2026-12-18", false).map((x) => x.id)).toEqual(["c", "b", "a"]);
    expect(orderSemesters(list, "2026-12-18", true).map((x) => x.id)).toEqual(["c", "b", "a", "d"]);
  });

  it("cor desconhecida cai no cinza; todas da paleta são reconhecidas", () => {
    expect(subjectColor("#123456").hex).toBe("#cbd5e1");
    expect(subjectColor(null).hex).toBe("#cbd5e1");
    for (const c of SUBJECT_COLORS) expect(subjectColor(c.hex)).toBe(c);
  });
});

describe("UC03: lista de matérias nos dois visuais", () => {
  const row = { id: UUID, semester_id: UUID, name: "Álgebra", color: "#7dd3fc", weekly_goal_minutes: 360, teacher: "Prof. Souza", archived_at: null };

  for (const [view, List] of [["margem", SubjectMargin], ["índice", SubjectIndex]] as const) {
    const render = (over: Partial<SubjectRow> = {}) => renderToStaticMarkup(createElement(List, { subjects: [{ ...row, ...over }] }));

    it(`${view}: mostra meta, professor e link, sem style inline`, () => {
      const html = render();
      for (const text of ["Álgebra", "6 h", "na semana", "Prof. Souza", `href="/materias/${UUID}"`]) expect(html).toContain(text);
      expect(html).not.toContain("style=");
    });

    it(`${view}: sem meta e arquivada ficam explícitas`, () => {
      const html = render({ weekly_goal_minutes: null, teacher: null, archived_at: "2026-12-01T00:00:00Z" });
      expect(html).toContain("sem meta");
      expect(html).toContain("arquivada");
      expect(html).not.toContain("na semana");
    });
  }
});

describe("visual escolhido (cookie do aparelho)", () => {
  it("só aceita o valor conhecido; o resto cai no primeiro desenho", () => {
    expect(readView("1")).toBe(1);
    for (const value of [undefined, "", "0", "2", "<b>"]) expect(readView(value)).toBe(0);
  });
});
