import { describe, expect, it } from "vitest";
import { databaseUrl } from "./db";

describe.runIf(process.env.CI)("CI: os testes de banco não podem ser pulados", () => {
  it("TEST_DATABASE_URL está definida", () => {
    expect(databaseUrl, "defina TEST_DATABASE_URL no workflow").toBeTruthy();
  });

  it("aponta só para o banco local descartável, nunca para um projeto da nuvem", () => {
    expect(databaseUrl).toMatch(/@(127\.0\.0\.1|localhost)[:/]/);
  });
});
