import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TogetherBook, TogetherCircles } from "@/components/juntos/together";
import type { Person } from "@/lib/juntos/identity";
import { buildSide, type StatusRow } from "@/lib/juntos/status";

// UC05: o que o cartão mostra a partir da resposta do banco, sem banco.

const people: Person[] = [
  { userId: "a", name: "Ana", identity: "user-one" },
  { userId: "b", name: "Bia", identity: "user-two" },
];
const row = (over: Partial<StatusRow>): StatusRow => ({ user_id: "b", state: "studying", subject_name: "Álgebra", active_ms: 600_000, ...over });
const side = (rows: StatusRow[], elapsed = 0) => buildSide("user-two", "a", people, rows, elapsed);

describe("UC05: cartão do outro", () => {
  it("o tempo anda só para quem está estudando", () => {
    expect(side([row({})], 120_000)).toMatchObject({ status: "studying", subject: "Álgebra", time: "12:00" });
    expect(side([row({ state: "paused" })], 120_000)).toMatchObject({ status: "paused", time: "10:00" });
  });

  it("conta os segundos ao vivo e mostra as horas só quando há", () => {
    expect(side([row({})], 7_900)).toMatchObject({ time: "10:07" });
    expect(side([row({ active_ms: 0 })])).toMatchObject({ time: "00:00" });
    expect(side([row({ active_ms: 3_909_000 })])).toMatchObject({ time: "1:05:09" });
  });

  it("horas ocultas: status e matéria, sem tempo", () => {
    const hidden = side([row({ active_ms: null })], 120_000);
    expect(hidden).toMatchObject({ status: "studying", subject: "Álgebra" });
    for (const View of [TogetherCircles, TogetherBook]) {
      const markup = renderToStaticMarkup(h(View, { left: { person: "user-one", pending: true }, right: hidden }));
      expect(markup).toContain("Álgebra");
      expect(markup).not.toContain("text-timer");
    }
  });

  it.each([[[]], [[row({ state: "unavailable" })]], [[row({ state: "outro" })]]])(
    "sem resposta conhecida fica indisponível, sem matéria nem tempo (%#)",
    (rows) => {
      expect(side(rows)).toEqual({ person: "user-two", name: "Bia", isMe: false, status: "unavailable" });
    },
  );
});
