import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar, initialOf } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { StatusPill, type Status } from "@/components/ui/status-pill";
import { Switch } from "@/components/ui/switch";

// Componentes base do design system (web/DESIGN_SYSTEM.md). Sem navegador: renderiza para HTML no servidor.
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const SCRIPT = "<img src=x onerror=alert(1)>";

describe("componentes: texto puro", () => {
  it("texto com marcação é escapado, nunca vira HTML", () => {
    for (const out of [
      html(h(Button, null, SCRIPT)),
      html(h(Chip, null, SCRIPT)),
      html(h(Field, { label: SCRIPT, hint: SCRIPT, error: SCRIPT })),
      html(h(Switch, { label: SCRIPT, checked: false, onCheckedChange: () => {} })),
      html(h(Avatar, { name: SCRIPT })),
    ]) {
      expect(out).not.toContain("<img");
      expect(out).toContain("&lt;img");
    }
  });
});

describe("componentes: botão e chip", () => {
  it("botão não envia formulário por engano (type=button) e respeita disabled", () => {
    const out = html(h(Button, { disabled: true, children: "Salvar" }));
    expect(out).toContain('type="button"');
    expect(out).toContain("disabled");
  });

  it("o roxo cheio só é fundo de botão com on-primary por cima", () => {
    const out = html(h(Button, null, "Iniciar"));
    expect(out).toContain("bg-primary");
    expect(out).toContain("text-on-primary");
    expect(out).not.toContain("text-primary ");
  });

  it("alvo de toque de pelo menos 44px", () => {
    expect(html(h(Button, null, "a"))).toContain("min-h-11");
    expect(html(h(Chip, null, "a"))).toContain("min-h-11");
  });

  it("chip expõe o estado em aria-pressed", () => {
    expect(html(h(Chip, { selected: true, children: "Arquivadas" }))).toContain('aria-pressed="true"');
    expect(html(h(Chip, null, "Arquivadas"))).toContain('aria-pressed="false"');
  });
});

describe("componentes: avatar", () => {
  it("mostra a inicial do nome (com acento) e '?' quando vazio", () => {
    expect(initialOf("ana")).toBe("A");
    expect(initialOf("  érica")).toBe("É");
    expect(initialOf("")).toBe("?");
    expect(initialOf("   ")).toBe("?");
  });

  it("a identidade usa a cor da pessoa, mas a inicial continua visível", () => {
    const one = html(h(Avatar, { name: "Ana", person: "user-one" }));
    const two = html(h(Avatar, { name: "Bia", person: "user-two" }));
    expect(one).toContain("ring-user-one");
    expect(two).toContain("ring-user-two");
    expect(one).toContain(">A<");
    expect(two).toContain(">B<");
    expect(one).toContain('aria-label="Ana"');
  });
});

describe("componentes: status", () => {
  const LABELS: Record<Status, string> = {
    studying: "Estudando",
    paused: "Em pausa",
    offline: "Offline",
    unavailable: "Indisponível",
  };

  it("todo estado aparece em texto, não só em cor", () => {
    for (const [status, label] of Object.entries(LABELS)) {
      expect(html(h(StatusPill, { status: status as Status }))).toContain(label);
    }
  });

  it("sobre um tint de identidade a pílula usa o fundo da página e mantém o texto do estado", () => {
    const out = html(h(StatusPill, { status: "studying", onTint: true }));
    expect(out).toContain("bg-surface-page");
    expect(out).toContain("text-success-text");
    expect(out).not.toContain("bg-success-tint");
    expect(out).toContain("Estudando");
  });

  it("indisponível é discreto (neutro), não usa a cor de erro", () => {
    const out = html(h(StatusPill, { status: "unavailable" }));
    expect(out).not.toContain("danger");
  });
});

describe("componentes: campo e interruptor", () => {
  it("o rótulo aponta para o campo", () => {
    const out = html(h(Field, { label: "Nome" }));
    const id = out.match(/<label for="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(out).toContain(`id="${id}"`);
  });

  it("erro marca o campo como inválido e liga a mensagem ao campo", () => {
    const out = html(h(Field, { label: "Nome", error: "Informe um nome." }));
    expect(out).toContain('aria-invalid="true"');
    const describedBy = out.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(describedBy).toBeTruthy();
    expect(out).toContain(`id="${describedBy}"`);
    expect(out).toContain("Informe um nome.");
  });

  it("sem erro o campo não é marcado como inválido", () => {
    expect(html(h(Field, { label: "Nome" }))).not.toContain("aria-invalid");
  });

  it("o interruptor é um switch acessível com o estado em aria-checked", () => {
    const on = html(h(Switch, { label: "Mostrar horas", checked: true, onCheckedChange: () => {} }));
    const off = html(h(Switch, { label: "Mostrar horas", checked: false, onCheckedChange: () => {} }));
    expect(on).toContain('role="switch"');
    expect(on).toContain('aria-checked="true"');
    expect(off).toContain('aria-checked="false"');
  });
});
