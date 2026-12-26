import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TogetherBook, TogetherCircles, type TogetherSide } from "@/components/juntos/together";
import { assignIdentities, type ProfileRow } from "@/lib/juntos/identity";

// Tela do Juntos (nos dois visuais: Círculos e Livro). Sem banco: identidade e renderização. A leitura dos perfis pelo grupo
// (o outro vê o perfil, quem é de fora não) já é testada em uc01-profiles.test.ts.
const SCRIPT = "<img src=x onerror=alert(1)>";

const profile = (user_id: string, created_at: string, display_name = user_id): ProfileRow => ({
  user_id,
  display_name,
  created_at,
});

describe("juntos: identidade das pessoas", () => {
  const older = profile("b", "2026-12-08T10:00:00Z");
  const newer = profile("a", "2026-12-09T10:00:00Z");

  it("o perfil mais antigo é user-one e o outro é user-two", () => {
    expect(assignIdentities([older, newer]).map((p) => [p.userId, p.identity])).toEqual([
      ["b", "user-one"],
      ["a", "user-two"],
    ]);
  });

  it("não depende da ordem em que o banco devolveu as linhas (as duas pessoas veem as mesmas cores)", () => {
    expect(assignIdentities([newer, older])).toEqual(assignIdentities([older, newer]));
  });

  it("empate de data desempata por user_id, sempre igual", () => {
    const x = profile("x", "2026-12-08T10:00:00Z");
    const y = profile("y", "2026-12-08T10:00:00Z");
    expect(assignIdentities([y, x])[0].userId).toBe("x");
    expect(assignIdentities([x, y])[0].userId).toBe("x");
  });

  it("só duas vagas: uma terceira pessoa fica de fora (D13)", () => {
    const third = profile("c", "2026-12-10T10:00:00Z");
    expect(assignIdentities([third, newer, older]).map((p) => p.userId)).toEqual(["b", "a"]);
  });

  it("uma pessoa sozinha é user-one; nenhuma pessoa dá lista vazia", () => {
    expect(assignIdentities([newer]).map((p) => p.identity)).toEqual(["user-one"]);
    expect(assignIdentities([])).toEqual([]);
  });
});

describe.each([
  ["Círculos", TogetherCircles],
  ["Livro", TogetherBook],
] as const)("juntos: visual %s", (_name, View) => {
  const html = (left: TogetherSide, right: TogetherSide) => renderToStaticMarkup(h(View, { left, right }));
  const unavailable = (person: "user-one" | "user-two", name: string): TogetherSide => ({ person, name, status: "unavailable" });

  it("status indisponível mostra o mesmo texto e nenhum tempo nem matéria", () => {
    const out = html(unavailable("user-one", "Borges"), unavailable("user-two", "Emilly"));
    expect(out).toContain("Status indisponível no momento.");
    expect(out).not.toContain("Estudando");
    expect(out).not.toContain("text-timer");
  });

  it("não explica o motivo: nada de 'oculto', 'escolheu' ou 'conexão' na tela", () => {
    const out = html(unavailable("user-one", "Borges"), unavailable("user-two", "Emilly")).toLowerCase();
    for (const word of ["ocult", "escolheu", "conexão", "conexao", "privacidade"]) expect(out).not.toContain(word);
  });

  it("estudando mostra tempo e matéria; a outra pessoa indisponível não", () => {
    const out = html(
      { person: "user-one", name: "Borges", status: "studying", subject: "Álgebra linear", time: "25:14" },
      unavailable("user-two", "Emilly"),
    );
    expect(out).toContain("25:14");
    expect(out).toContain("Álgebra linear");
    expect(out).toContain("Estudando");
    expect(out.match(/Status indisponível no momento\./g)).toHaveLength(1);
  });

  it("posição fixa: user-one à esquerda e user-two à direita, com nome e inicial", () => {
    const out = html(unavailable("user-one", "Borges"), unavailable("user-two", "Emilly"));
    expect(out.indexOf("Borges")).toBeLessThan(out.indexOf("Emilly"));
    expect(out).toContain(">B<");
    expect(out).toContain(">E<");
  });

  it("marca a própria pessoa com 'você'", () => {
    const mine = html({ ...unavailable("user-one", "Borges"), isMe: true }, unavailable("user-two", "Emilly"));
    expect(mine.match(/você/g)).toHaveLength(1);
  });

  it("quem ainda não entrou aparece como pendente, sem status nem nome", () => {
    const out = html(unavailable("user-one", "Borges"), { person: "user-two", pending: true });
    expect(out).toContain("Ainda não entrou");
    expect(out).not.toContain("Emilly");
  });

  it("nome com marcação é escapado, nunca vira HTML", () => {
    const out = html(unavailable("user-one", SCRIPT), unavailable("user-two", "Emilly"));
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
  });

  it("o botão só existe quando há ação", () => {
    const without = html(unavailable("user-one", "Borges"), unavailable("user-two", "Emilly"));
    const withAction = html(unavailable("user-one", "Borges"), { ...unavailable("user-two", "Emilly"), action: "Dar um toque" });
    expect(without).not.toContain("<button");
    expect(withAction).toContain("Dar um toque");
  });
});

describe("juntos: encontro dos círculos", () => {
  const studying = (person: "user-one" | "user-two"): TogetherSide => ({ person, name: person, status: "studying" });
  const circles = (left: TogetherSide, right: TogetherSide) => renderToStaticMarkup(h(TogetherCircles, { left, right }));

  it("só acende com os dois estudando", () => {
    const lit = circles(studying("user-one"), studying("user-two"));
    expect(lit).toContain("Vocês dois estão estudando agora.");
    // o roxo por último: por cima dos dois círculos
    expect(lit).toMatch(/<circle[^>]*><\/circle><circle[^>]*><\/circle><path class="fill-primary"/);
    for (const status of ["paused", "offline", "unavailable"] as const) {
      const out = circles(studying("user-one"), { person: "user-two", name: "Bia", status });
      expect(out).not.toContain("Vocês dois");
      expect(out).not.toContain("fill-primary");
    }
  });
});
