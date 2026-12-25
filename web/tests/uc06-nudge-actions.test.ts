import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendNudge } from "@/app/juntos/actions";

// UC06 (#56, #57): o que quem toca recebe de volta e quando o push sai. Banco e envio são de mentira.

const state = vi.hoisted(() => ({
  rpc: "ok",
  mutedUntil: null as string | null,
  muteError: null as object | null,
  devices: [] as { endpoint: string; p256dh: string; auth: string }[],
  result: "sent" as "sent" | "gone" | "failed",
  sent: [] as { title: string; body: string; url: string }[],
  deleted: [] as string[],
  tasks: [] as (() => Promise<void>)[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => void state.tasks.push(task) }));
vi.mock("@/lib/subjects/load", () => ({
  requireSession: async () => ({
    userId: "11111111-1111-4111-8111-111111111111",
    supabase: {
      rpc: async () => ({ data: state.rpc, error: null }),
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { display_name: "Ana" } }) }) }) }),
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () =>
          table === "nudge_mutes"
            ? {
                maybeSingle: async () => ({
                  data: state.mutedUntil ? { muted_until: state.mutedUntil } : null,
                  error: state.muteError,
                }),
              }
            : Promise.resolve({ data: state.devices, error: null }),
      }),
      delete: () => ({ eq: async (_column: string, endpoint: string) => (state.deleted.push(endpoint), { error: null }) }),
    }),
  }),
}));
vi.mock("@/lib/push/send", () => ({
  sendPush: async (_device: unknown, message: (typeof state.sent)[number]) => (state.sent.push(message), state.result),
}));

const other = "22222222-2222-4222-8222-222222222222";
const deliver = async () => {
  for (const task of state.tasks) await task();
};

beforeEach(() => {
  Object.assign(state, { rpc: "ok", mutedUntil: null, muteError: null, result: "sent", sent: [], deleted: [], tasks: [] });
  state.devices = [{ endpoint: "https://fcm.googleapis.com/fcm/send/a", p256dh: "p", auth: "a" }];
});

describe("UC06: dar um toque", () => {
  it("avisa só quem chamou, sem matéria nem tempo", async () => {
    expect(await sendNudge(other)).toEqual({ ok: true, text: "Toque enviado." });
    await deliver();
    expect(state.sent).toEqual([{ title: "Nossa Sala", body: "Ana te deu um toque.", url: "/juntos" }]);
  });

  it("silenciado: a resposta é a mesma e nada é enviado", async () => {
    state.mutedUntil = "infinity";
    expect(await sendNudge(other)).toEqual({ ok: true, text: "Toque enviado." });
    await deliver();
    expect(state.sent).toEqual([]);
  });

  it("se não der para conferir o silêncio, não envia", async () => {
    state.muteError = { code: "500" };
    await sendNudge(other);
    await deliver();
    expect(state.sent).toEqual([]);
  });

  it.each([
    ["too_soon", "Espere um minuto para tocar de novo."],
    ["daily_limit", "Você chegou ao limite de 20 toques hoje."],
    ["unavailable", "Não foi possível enviar o toque."],
  ])("recusado pelo banco (%s): explica e não envia", async (rpc, text) => {
    state.rpc = rpc;
    expect(await sendNudge(other)).toEqual({ ok: false, text });
    expect(state.tasks).toHaveLength(0);
  });

  it("destinatário inválido não chega ao banco", async () => {
    expect((await sendNudge("x")).ok).toBe(false);
    expect(state.tasks).toHaveLength(0);
  });

  it("apaga o aparelho que não recebe mais", async () => {
    state.result = "gone";
    await sendNudge(other);
    await deliver();
    expect(state.deleted).toEqual(["https://fcm.googleapis.com/fcm/send/a"]);
  });
});
