import { redirect } from "next/navigation";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";
import { PrivacyForm } from "@/components/privacy/privacy-form";
import { Notice } from "@/components/ui/notice";
import { guard } from "@/lib/forms/guard";
import { danger, success } from "@/lib/forms/notice";
import { PRIVACY_ITEMS } from "@/lib/privacy/settings";

vi.mock("server-only", () => ({}));

// Falhas nas telas atuais: a ação que não chega ao servidor vira aviso, e não uma tela caída.

describe("guard: chamada ao servidor feita pelo cliente", () => {
  it("devolve o resultado quando dá certo", async () => {
    expect(await guard(async () => "ok", "falhou")).toBe("ok");
  });

  it("sem rede, devolve a falha combinada em vez de lançar", async () => {
    const offline = async (): Promise<string> => {
      throw new TypeError("Failed to fetch");
    };
    expect(await guard(offline, "falhou")).toBe("falhou");
  });

  it("deixa passar o redirecionamento do Next", async () => {
    await expect(guard(async () => redirect("/materias"), "falhou")).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
  });
});

describe("avisos e tela de erro", () => {
  it("o aviso é anunciado e escapa marcação", () => {
    const out = renderToStaticMarkup(h(Notice, { message: danger("<img src=x>", "<b>x</b>") }));
    expect(out).toContain('role="alert"');
    expect(out).not.toMatch(/<img|<b>/);
    expect(out).not.toContain("style=");
  });

  it("sucesso não interrompe o leitor de tela, e sem detalhe não sobra linha vazia", () => {
    const out = renderToStaticMarkup(h(Notice, { message: success("Perfil salvo") }));
    expect(out).toContain('role="status"');
    expect(out.match(/<p[ >]/g)).toHaveLength(1);
  });

  it("a tela de erro oferece tentar de novo e não mostra o erro original", () => {
    const out = renderToStaticMarkup(h(ErrorPage, { error: new Error("segredo do banco"), retry: () => {} }));
    expect(out).toContain("Tentar de novo");
    expect(out).toContain('href="/hoje"');
    expect(out).not.toContain("segredo do banco");
  });

  it("horas, status e progresso dos planos já valem no app; o resto ainda não", () => {
    expect(PRIVACY_ITEMS.filter((item) => item.ready).map((item) => item.column)).toEqual(["hide_hours", "hide_status", "hide_plan_progress"]);
  });
});

describe("tela de privacidade", () => {
  it("interruptor ligado quer dizer visível: o contrário do que o banco guarda", () => {
    const settings = { hide_hours: true, hide_status: false, hide_performance: false, hide_mistakes: false, hide_plan_progress: false };
    const out = renderToStaticMarkup(h(PrivacyForm, { settings }));
    expect(out.match(/aria-checked="(true|false)"/g)).toEqual(['aria-checked="false"', ...Array(4).fill('aria-checked="true"')]);
    expect(out.match(/Oculto<\/span>/g)).toHaveLength(1);
  });
});
