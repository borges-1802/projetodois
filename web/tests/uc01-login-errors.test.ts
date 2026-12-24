import { describe, expect, it } from "vitest";
import { loginErrorMessage } from "@/app/login/errors";

describe("UC01: mensagens de erro do login", () => {
  it("mostra a mensagem dos códigos conhecidos", () => {
    expect(loginErrorMessage("not_allowed")).toContain("não tem acesso");
    expect(loginErrorMessage("auth")).toContain("Não foi possível entrar");
  });

  it("código desconhecido ou com marcação vira a mensagem genérica, sem repetir o texto", () => {
    for (const code of ["xyz", "<script>alert(1)</script>", ""]) {
      const message = loginErrorMessage(code);
      expect(message, code).toContain("Não foi possível entrar");
      expect(message, code).not.toContain(code || "\u0000");
    }
  });

  it("chaves herdadas de objeto não viram função nem quebram a tela", () => {
    for (const code of ["toString", "constructor", "__proto__", "valueOf", "hasOwnProperty"]) {
      expect(typeof loginErrorMessage(code), code).toBe("string");
    }
  });

  it("sem erro (ou valor que não é texto) não mostra nada", () => {
    for (const value of [undefined, ["auth", "auth"], 1, null]) {
      expect(loginErrorMessage(value)).toBeNull();
    }
  });
});
