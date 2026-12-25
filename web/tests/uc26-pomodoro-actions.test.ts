import { beforeEach, describe, expect, it, vi } from "vitest";
import { endFocusBlock } from "@/app/hoje/actions";

// UC26: a pausa automática vem de uma tela que pode estar desatualizada. Banco de mentira.

const state = vi.hoisted(() => ({ resumedAt: "", calls: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/lib/subjects/load", () => ({
  requireSession: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      is: () => query,
      maybeSingle: async () => ({
        data: { last_resumed_at: state.resumedAt, active_ms: 0, paused_at: null, focus_ms: 1_500_000 },
        error: null,
      }),
    };
    return {
      userId: "11111111-1111-4111-8111-111111111111",
      supabase: {
        from: () => query,
        rpc: async (name: string) => {
          state.calls.push(name);
          return { data: name === "study_clock" ? "2027-03-01T10:30:00.000Z" : "ok", error: null };
        },
      },
    };
  },
}));

const SESSION = "3f1c2b8a-9d4e-4f6a-8b2c-1a2b3c4d5e6f";

describe("UC26: pausa automática no fim do bloco", () => {
  beforeEach(() => {
    state.calls = [];
  });

  it("pausa quando o bloco acabou", async () => {
    state.resumedAt = "2027-03-01T10:00:00.000Z";
    await endFocusBlock(SESSION);
    expect(state.calls).toContain("pause_study_session");
  });

  it("não pausa um bloco em andamento (retomado em outro aparelho)", async () => {
    state.resumedAt = "2027-03-01T10:20:00.000Z";
    await endFocusBlock(SESSION);
    expect(state.calls).not.toContain("pause_study_session");
  });
});
