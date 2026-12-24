import { describe, expect, it } from "vitest";
import { PRIVACY_COLUMNS, privacyChangeSchema } from "@/lib/privacy/settings";

// UC07 (#25): o que a tela pode pedir ao servidor.

describe("UC07: validação da mudança de privacidade", () => {
  it("cobre as cinco categorias", () => {
    expect([...PRIVACY_COLUMNS].sort()).toEqual(
      ["hide_hours", "hide_mistakes", "hide_performance", "hide_plan_progress", "hide_status"],
    );
  });

  it.each(PRIVACY_COLUMNS)("aceita %s ligado e desligado", (column) => {
    for (const hidden of [true, false]) expect(privacyChangeSchema.safeParse({ column, hidden }).success).toBe(true);
  });

  it.each([
    { column: "user_id", hidden: true },
    { column: "updated_at", hidden: true },
    { column: "hide_hours", hidden: "false" },
    { column: "hide_hours", hidden: null },
  ])("recusa %o", (change) => {
    expect(privacyChangeSchema.safeParse(change).success).toBe(false);
  });
});
