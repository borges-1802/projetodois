import { beforeEach, describe, expect, it, vi } from "vitest";
import { isSubscribed, saveSubscription, sendTestNotification } from "@/app/notificacoes/actions";

// UC25 (#51): o que as actions respondem em cada situação. O banco e o envio são de mentira; o RLS é testado
// em uc25-push.test.ts.

const state = vi.hoisted(() => ({
  row: null as object | null,
  readError: null as object | null,
  insertError: null as { code: string } | null,
  deleted: 0,
  sent: "sent" as "sent" | "gone" | "failed",
}));

vi.mock("@/lib/subjects/load", () => ({
  requireSession: async () => ({
    supabase: {
      from: () => ({
        insert: async () => ({ error: state.insertError }),
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: state.readError }) }) }),
        delete: () => ({ eq: async () => (state.deleted++, { error: null }) }),
      }),
    },
  }),
}));
vi.mock("@/lib/push/send", () => ({ sendPush: async () => state.sent }));

const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
const input = { endpoint, keys: { p256dh: `B${"a".repeat(86)}`, auth: "b".repeat(22) } };
const row = { endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth };

beforeEach(() => Object.assign(state, { row: null, readError: null, insertError: null, deleted: 0, sent: "sent" }));

describe("UC25: actions de notificações", () => {
  it("a tela só mostra ativado se a inscrição for desta conta", async () => {
    expect(await isSubscribed(endpoint)).toBe(false);
    state.row = row;
    expect(await isSubscribed(endpoint)).toBe(true);
    expect(await isSubscribed("https://exemplo.com/x")).toBe(false);
  });

  it("ativar de novo um aparelho já gravado nesta conta não é erro", async () => {
    state.insertError = { code: "23505" };
    state.row = row;
    expect(await saveSubscription(input)).toBeNull();
  });

  it("aparelho gravado em outra conta, ou outra falha do banco, é erro", async () => {
    state.insertError = { code: "23505" };
    expect(await saveSubscription(input)).toMatchObject({ title: "Não foi possível ativar" });
    state.insertError = { code: "42501" };
    state.row = row;
    expect(await saveSubscription(input)).toMatchObject({ title: "Não foi possível ativar" });
  });

  it("falha ao ler não é confundida com aparelho não inscrito", async () => {
    state.readError = { code: "500" };
    expect(await sendTestNotification(endpoint)).toMatchObject({ title: "Não foi possível enviar o teste" });
  });

  it("apaga a inscrição que o serviço de push diz não existir mais", async () => {
    state.row = row;
    state.sent = "gone";
    expect(await sendTestNotification(endpoint)).toMatchObject({ title: "Não foi possível enviar o teste" });
    expect(state.deleted).toBe(1);
  });
});
