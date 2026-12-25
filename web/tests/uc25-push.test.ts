import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { subscriptionSchema } from "@/lib/push/schema";
import { asAnon, asUser, createAllowedUser, databaseUrl, type Db, expectDenied, withRollback } from "./db";

// UC25 (#50, #51): inscrições de push (só do próprio dono, só para serviços de push conhecidos) e o service worker.

const P256DH = `B${"a".repeat(86)}`;
const AUTH = "b".repeat(22);

const GOOD_ENDPOINTS = [
  "https://fcm.googleapis.com/fcm/send/abc:APA91b-x_y",
  "https://updates.push.services.mozilla.com/wpush/v2/gAAAAA",
  "https://web.push.apple.com/QGuQyavXutnMH",
  "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2fab%3d",
];

// O servidor faz uma requisição para o endereço guardado: fora dos serviços de push, seria usado para chamar qualquer site.
const BAD_ENDPOINTS = [
  "http://fcm.googleapis.com/fcm/send/abc",
  "https://exemplo.com/push",
  "https://fcm.googleapis.com.exemplo.com/x",
  "https://exemplo.com/https://fcm.googleapis.com/x",
  "https://fcm.googleapis.com@exemplo.com/x",
  "https://fcm.googleapis.com:8443/x",
  "https://evilpush.apple.com/x",
  "https://127.0.0.1/x",
  "https://fcm.googleapis.com/x y",
  "https://fcm.googleapis.com/x\nHost: exemplo.com",
  `https://fcm.googleapis.com/${"a".repeat(1000)}`,
];

const parse = (endpoint: string, keys = { p256dh: P256DH, auth: AUTH }) => subscriptionSchema.safeParse({ endpoint, keys });

describe("UC25: validação da inscrição no servidor", () => {
  it.each(GOOD_ENDPOINTS)("aceita %s", (endpoint) => expect(parse(endpoint).success).toBe(true));
  it.each(BAD_ENDPOINTS)("recusa %j", (endpoint) => expect(parse(endpoint).success).toBe(false));

  it("recusa chaves de tamanho ou alfabeto errado", () => {
    expect(parse(GOOD_ENDPOINTS[0], { p256dh: "curta", auth: AUTH }).success).toBe(false);
    expect(parse(GOOD_ENDPOINTS[0], { p256dh: P256DH, auth: `${"b".repeat(21)} ` }).success).toBe(false);
  });
});

describe.skipIf(!databaseUrl)("UC25: inscrições no banco", () => {
  const insert = "insert into public.push_subscriptions (endpoint, p256dh, auth) values ($1, $2, $3)";
  const add = (db: Db, endpoint: string) => db.query(insert, [endpoint, P256DH, AUTH]);
  const count = async (db: Db) => Number((await db.query("select count(*) from public.push_subscriptions")).rows[0].count);

  it("cada pessoa vê e apaga só os próprios aparelhos", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, ana.id, () => add(db, GOOD_ENDPOINTS[0]));

      await asUser(db, bia.id, async () => {
        expect(await count(db)).toBe(0);
        expect((await db.query("delete from public.push_subscriptions")).rowCount).toBe(0);
      });
      await asUser(db, ana.id, async () => {
        expect(await count(db)).toBe(1);
        expect((await db.query("delete from public.push_subscriptions")).rowCount).toBe(1);
      });
    }));

  it("ninguém escolhe o dono, edita uma inscrição ou usa o aparelho já inscrito por outro", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, ana.id, () => add(db, GOOD_ENDPOINTS[0]));
      await asUser(db, bia.id, async () => {
        await expectDenied(db, "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)", [
          ana.id,
          GOOD_ENDPOINTS[1],
          P256DH,
          AUTH,
        ]);
        await expectDenied(db, "update public.push_subscriptions set endpoint = $1", [GOOD_ENDPOINTS[1]]);
        await expectDenied(db, insert, [GOOD_ENDPOINTS[0], P256DH, AUTH]);
      });
    }));

  it("o banco recusa os mesmos endereços que o servidor", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        for (const endpoint of BAD_ENDPOINTS) await expectDenied(db, insert, [endpoint, P256DH, AUTH]);
        for (const endpoint of GOOD_ENDPOINTS) expect((await add(db, endpoint)).rowCount).toBe(1);
      });
    }));

  it("guarda no máximo 10 aparelhos: o mais antigo sai", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        for (let i = 0; i < 12; i++) await add(db, `${GOOD_ENDPOINTS[0]}${i}`);
        expect(await count(db)).toBe(10);
        const first = await db.query("select 1 from public.push_subscriptions where endpoint = $1", [`${GOOD_ENDPOINTS[0]}0`]);
        expect(first.rows).toHaveLength(0);
      });
    }));

  it("e-mail bloqueado e visitante não acessam", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, () => add(db, GOOD_ENDPOINTS[0]));
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [ana.email]);
      await asUser(db, ana.id, async () => {
        expect(await count(db)).toBe(0);
        await expectDenied(db, insert, [GOOD_ENDPOINTS[1], P256DH, AUTH]);
      });
      await asAnon(db, () => expectDenied(db, "select * from public.push_subscriptions"));
    }));
});

describe("UC25: service worker mostra a notificação", () => {
  function load() {
    const handlers: Record<string, (event: unknown) => void> = {};
    const shown: [string, { body: string; data: { url: string } }][] = [];
    const opened: string[] = [];
    const self = {
      addEventListener: (name: string, handler: (event: unknown) => void) => (handlers[name] = handler),
      location: { origin: "https://app.exemplo", hostname: "app.exemplo" },
      registration: { showNotification: async (title: string, options: never) => void shown.push([title, options]) },
      clients: { matchAll: async () => [], openWindow: async (url: string) => void opened.push(url) },
    };
    runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL });

    async function fire(name: string, event: object) {
      const waiting: Promise<unknown>[] = [];
      handlers[name]({ ...event, waitUntil: (p: Promise<unknown>) => waiting.push(p) });
      await Promise.all(waiting);
    }
    const click = (url: string) => fire("notificationclick", { notification: { data: { url }, close() {} } });
    return { fire, click, shown, opened };
  }

  it("mostra título e texto recebidos", async () => {
    const sw = load();
    await sw.fire("push", { data: { json: () => ({ title: "Nossa Sala", body: "Teste", url: "/juntos" }) } });
    expect(sw.shown[0][0]).toBe("Nossa Sala");
    expect(sw.shown[0][1]).toMatchObject({ body: "Teste", data: { url: "/juntos" } });
  });

  it("push sem conteúdo ainda avisa (o navegador exige mostrar algo)", async () => {
    const sw = load();
    await sw.fire("push", { data: null });
    expect(sw.shown).toHaveLength(1);
  });

  it("o toque na notificação só abre páginas do próprio app", async () => {
    const sw = load();
    await sw.click("/juntos");
    await sw.click("https://exemplo.com/x");
    await sw.click("//exemplo.com/x");
    expect(sw.opened).toEqual(["https://app.exemplo/juntos", "https://app.exemplo/", "https://app.exemplo/"]);
  });
});
