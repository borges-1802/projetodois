import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppNav } from "@/components/nav/app-nav";
import { tabOf } from "@/components/nav/tabs";
import { TimerPanel } from "@/components/timer/timer-panel";
import { shortDay, studiedOn } from "@/lib/history/time";

// UC11 (#162): abas, faixa da sessão e Hoje como tela inicial.

const path = vi.hoisted(() => ({ now: "/hoje" }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  usePathname: () => path.now,
  useRouter: () => ({ refresh() {} }),
}));

const open = {
  subjectName: "Física",
  subjectColor: "#7dd3fc",
  paused: false,
  elapsedMs: 1_514_000,
  serverNow: "2027-03-01T10:00:00Z",
  pausedForMs: 0,
  pomodoro: null,
};
const nav = (pathname: string, session: typeof open | null = null) => {
  path.now = pathname;
  return renderToStaticMarkup(h(AppNav, { session }));
};

describe("UC11: abas", () => {
  it.each([
    ["/hoje/sessao/1", "/hoje"],
    ["/materias/1/editar", "/materias"],
    ["/planos/1", "/materias"],
    ["/juntos", "/juntos"],
    ["/eu/pomodoro", "/eu"],
    ["/privacidade", "/eu"],
    ["/hojeira", undefined],
  ])("%s fica na aba %s", (pathname, tab) => expect(tabOf(pathname)).toBe(tab));

  it("diz qual é a aba atual, e não aparece no login", () => {
    expect(nav("/juntos")).toMatch(/aria-current="page"[^>]*href="\/juntos"/);
    expect(nav("/planos/1")).toMatch(/aria-current="true"[^>]*href="\/materias"/);
    expect(nav("/juntos").match(/aria-current/g)).toHaveLength(1);
    expect(nav("/login")).toBe("");
  });

  it("a faixa aparece nas outras abas, com matéria e tempo, e não repete o cronômetro no Hoje", () => {
    expect(nav("/materias", open)).toContain("00:25:14");
    expect(nav("/materias", open)).toContain("Física");
    expect(nav("/hoje/sessao/1", open)).toContain("00:25:14");
    expect(nav("/hoje", open)).not.toContain("Física");
    expect(nav("/materias", { ...open, paused: true })).toContain("Em pausa");
    expect(nav("/materias", open)).not.toContain("style=");
  });
});

describe("Hoje: começar a estudar", () => {
  const subject = (id: string, name: string) => ({ id, name, color: "#7dd3fc", semester_id: "s", weekly_goal_minutes: null, teacher: null, archived_at: null });
  const groups = [{ id: "s", name: "2027.1", subjects: [subject("a", "Álgebra"), subject("b", "Física")] }];
  const minutes = { focus: 25, rest: 5 };
  const start = (last: object | null) => renderToStaticMarkup(h(TimerPanel, { session: null, groups, minutes, last } as never));

  it("sugere a última matéria estudada; sem histórico, a primeira", () => {
    const out = start({ subjectId: "b", when: "Ontem, 25 min" });
    expect(out).toContain('name="subject_id" value="b"');
    expect(out).toContain("Ontem, 25 min");
    expect(start(null)).toContain('name="subject_id" value="a"');
    expect(start({ subjectId: "arquivada", when: "" })).toContain('value="a"');
  });

  it("datas no fuso da pessoa", () => {
    const now = new Date("2027-03-03T02:00:00Z"); // terça, 23h em São Paulo
    const at = (iso: string) => studiedOn(iso, 1_500_000, "America/Sao_Paulo", now);
    expect(at("2027-03-03T01:00:00Z")).toBe("Hoje, 25 min");
    expect(at("2027-03-01T15:00:00Z")).toBe("Ontem, 25 min");
    expect(at("2027-02-26T15:00:00Z")).toBe("Sexta-feira, 25 min");
    expect(at("2027-01-10T15:00:00Z")).toBe("10/01/2027, 25 min");
    expect(shortDay("2027-02-27", "2027-03-02")).toBe("sáb");
    expect(shortDay("2027-01-10", "2027-03-02")).toBe("10/01");
  });
});
