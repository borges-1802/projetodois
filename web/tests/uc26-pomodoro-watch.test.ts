import { describe, expect, it, vi } from "vitest";
import { loadPomodoroWatch } from "@/lib/timer/load";

// UC26: o que o aviso em qualquer tela recebe. Banco de mentira.

const state = vi.hoisted(() => ({ resumedAt: "", now: "2027-03-01T10:10:00.000Z" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const query = {
      select: () => query,
      is: () => query,
      not: () => query,
      maybeSingle: async () => ({
        data: { id: "s", last_resumed_at: state.resumedAt, active_ms: 0, paused_at: null, focus_ms: 1_500_000, break_ms: 300_000 },
        error: null,
      }),
    };
    return { from: () => query, rpc: async () => ({ data: state.now, error: null }) };
  },
}));

describe("UC26: aviso do pomodoro em qualquer tela", () => {
  it("diz quanto falta para o fim do bloco", async () => {
    state.resumedAt = "2027-03-01T10:00:00.000Z";
    expect(await loadPomodoroWatch()).toMatchObject({ phase: "focus", paused: false, remainingMs: 15 * 60_000 });
  });

  it("retomar em outro aparelho conta como outro intervalo, para o aviso e a pausa valerem de novo", async () => {
    state.resumedAt = "2027-03-01T10:00:00.000Z";
    const before = await loadPomodoroWatch();
    state.resumedAt = "2027-03-01T10:05:00.000Z";
    const after = await loadPomodoroWatch();
    expect(after?.block).not.toBe(before?.block);
  });
});
