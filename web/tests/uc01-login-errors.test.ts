import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loginError } from "@/app/login/errors";
import { LoginScreen } from "@/app/login/login-screen";

vi.mock("@/app/login/actions", () => ({ signInWithGoogle: vi.fn() }));

describe("UC01: mensagens de erro do login", () => {
  it("mostra a mensagem e a saída dos códigos conhecidos", () => {
    expect(loginError("not_allowed")?.message.title).toContain("não tem acesso");
    expect(loginError("not_allowed")?.retry).toBe("Escolher outra conta");
    expect(loginError("auth")?.message.title).toContain("Não foi possível entrar");
  });

  it("código desconhecido ou com marcação vira a mensagem genérica, sem repetir o texto", () => {
    for (const code of ["xyz", "<script>alert(1)</script>", ""]) {
      const message = loginError(code)?.message.title;
      expect(message, code).toContain("Não foi possível entrar");
      expect(message, code).not.toContain(code || "\u0000");
    }
  });

  it("chaves herdadas de objeto não viram função nem quebram a tela", () => {
    for (const code of ["toString", "constructor", "__proto__", "valueOf", "hasOwnProperty"]) {
      expect(typeof loginError(code)?.message.title, code).toBe("string");
    }
  });

  it("sem erro (ou valor que não é texto) não mostra nada", () => {
    for (const value of [undefined, ["auth", "auth"], 1, null]) {
      expect(loginError(value)).toBeNull();
    }
  });
});

describe("UC01: tela de login", () => {
  const screen = (props: Partial<Parameters<typeof LoginScreen>[0]> = {}) =>
    renderToStaticMarkup(h(LoginScreen, { configured: true, error: null, ...props }));

  it("sem erro, mostra só a entrada com Google", () => {
    const out = screen();
    expect(out).toContain("Entrar com Google");
    expect(out).not.toContain('role="alert"');
    expect(out).not.toMatch(/<button[^>]* disabled=""/);
  });

  it("conta sem acesso: avisa e oferece escolher outra", () => {
    const out = screen({ error: loginError("not_allowed") });
    expect(out).toContain('role="alert"');
    expect(out).toContain("Escolher outra conta");
    expect(out).not.toContain("Entrar com Google");
  });

  it("sem o Supabase configurado, o botão fica desligado", () => {
    expect(screen({ configured: false })).toMatch(/<button[^>]* disabled=""/);
  });

  it("não usa estilo inline, que o CSP bloqueia", () => {
    expect(screen({ error: loginError("auth") })).not.toContain("style=");
  });
});
