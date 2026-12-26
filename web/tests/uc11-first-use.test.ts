import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NoSubjects } from "@/components/timer/no-subjects";

// UC11 (#162): o Hoje de quem ainda não tem matéria para estudar.
const screen = (hasSemester: boolean, hasArchived: boolean) => renderToStaticMarkup(h(NoSubjects, { hasSemester, hasArchived }));

describe("UC11: Hoje sem matéria", () => {
  it("sem semestre aberto, avisa que ele vem antes", () => {
    expect(screen(false, false)).toContain("Primeiro o semestre, depois a matéria.");
    expect(screen(true, false)).not.toContain("Primeiro o semestre");
  });

  it("só fala em primeira matéria para quem nunca cadastrou uma", () => {
    expect(screen(true, false)).toContain("Comece pela primeira matéria");
    expect(screen(true, false)).not.toContain("Ver arquivadas");
    expect(screen(true, true)).toContain("Nenhuma matéria ativa");
    expect(screen(true, true)).toContain("Ver arquivadas");
  });
});
