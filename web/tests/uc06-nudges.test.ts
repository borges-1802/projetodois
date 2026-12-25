import { describe, expect, it } from "vitest";
import { describeMute, isMuted, muteUntil } from "@/lib/nudges/mute";
import { asAnon, asServiceRole, asUser, createAllowedUser, databaseUrl, type Db, expectDenied, withRollback } from "./db";

// UC06 (#54, #55, #58): limite no banco, grupo, bloqueio e silêncio que quem toca não consegue ver.

describe("UC06: prazo do silêncio", () => {
  const now = new Date("2026-12-25T23:30:00-03:00");

  it("calcula 1 hora, amanhã às 8h no fuso da pessoa, ou sem prazo", () => {
    expect(muteUntil("hour", now, "America/Sao_Paulo")).toBe("2026-12-26T03:30:00.000Z");
    expect(muteUntil("tomorrow", now, "America/Sao_Paulo")).toBe("2026-12-26T11:00:00.000Z");
    expect(muteUntil("forever", now, "America/Sao_Paulo")).toBe("infinity");
  });

  it("de madrugada, \"até amanhã\" acaba às 8h daquela manhã", () => {
    const night = new Date("2026-12-26T01:00:00-03:00");
    expect(muteUntil("tomorrow", night, "America/Sao_Paulo")).toBe("2026-12-26T11:00:00.000Z");
  });

  it("descreve o prazo na tela", () => {
    const zone = "America/Sao_Paulo";
    expect(describeMute("2026-12-26T02:45:00+00:00", now, zone)).toBe("até 23:45");
    expect(describeMute("2026-12-26T11:00:00+00:00", now, zone)).toBe("até amanhã às 08:00");
    expect(describeMute("infinity", now, zone)).toBe("até você desligar");
  });

  it("vale enquanto o prazo não passa", () => {
    expect(isMuted(null, now.getTime())).toBe(false);
    expect(isMuted("infinity", now.getTime())).toBe(true);
    expect(isMuted("2026-12-26T03:00:00+00:00", now.getTime())).toBe(true);
    expect(isMuted("2026-12-26T02:00:00+00:00", now.getTime())).toBe(false);
  });
});

describe.skipIf(!databaseUrl)("UC06: toques no banco", () => {
  const send = async (db: Db, to: string) => (await db.query("select public.send_nudge($1) as result", [to])).rows[0].result as string;
  const count = async (db: Db) => Number((await db.query("select count(*) from public.nudges")).rows[0].count);
  const TODAY = "date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'";

  // direto na tabela, como dono do banco, para escolher o horário
  const insertAt = (db: Db, from: string, to: string, at: string, amount = 1) =>
    db.query(
      `insert into public.nudges (from_user, to_user, created_at)
       select $1, $2, ${at} + i * interval '1 millisecond' from generate_series(1, $3) as i`,
      [from, to, amount],
    );

  async function pair(db: Db) {
    return { ana: await createAllowedUser(db, "ana"), bia: await createAllowedUser(db, "bia") };
  }

  it("registra o toque, visível só para quem enviou e quem recebeu", () =>
    withRollback(async (db) => {
      const { ana, bia } = await pair(db);
      const caio = await createAllowedUser(db, "caio");
      expect(await asUser(db, ana.id, () => send(db, bia.id))).toBe("ok");
      for (const id of [ana.id, bia.id]) await asUser(db, id, async () => expect(await count(db)).toBe(1));
      await asUser(db, caio.id, async () => expect(await count(db)).toBe(0));
    }));

  it("recusa o segundo toque no mesmo minuto", () =>
    withRollback(async (db) => {
      const { ana, bia } = await pair(db);
      await asUser(db, ana.id, async () => {
        expect(await send(db, bia.id)).toBe("ok");
        expect(await send(db, bia.id)).toBe("too_soon");
      });
      await db.query("update public.nudges set created_at = created_at - interval '61 seconds' where from_user = $1", [ana.id]);
      expect(await asUser(db, ana.id, () => send(db, bia.id))).toBe("ok");
    }));

  it("recusa o 21º do dia; o que foi ontem não conta", () =>
    withRollback(async (db) => {
      const { ana, bia } = await pair(db);
      await insertAt(db, ana.id, bia.id, `${TODAY} - interval '1 hour'`, 20);
      expect(await asUser(db, ana.id, () => send(db, bia.id))).toBe("ok");
      await insertAt(db, ana.id, bia.id, TODAY, 19); // com o de agora, 20 hoje
      expect(await asUser(db, ana.id, () => send(db, bia.id))).toBe("daily_limit");
    }));

  it("não toca a si, quem saiu do grupo, quem foi bloqueado nem quem não existe", () =>
    withRollback(async (db) => {
      const { ana, bia } = await pair(db);
      const caio = await createAllowedUser(db, "caio");
      await db.query("update public.group_members set left_at = now() where user_id = $1", [bia.id]);
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [caio.email]);
      await asUser(db, ana.id, async () => {
        for (const to of [ana.id, bia.id, caio.id, "00000000-0000-4000-8000-000000000000"]) {
          expect(await send(db, to)).toBe("unavailable");
        }
        expect(await count(db)).toBe(0);
      });
    }));

  it("ninguém grava na tabela direto; bloqueado e visitante não tocam", () =>
    withRollback(async (db) => {
      const { ana, bia } = await pair(db);
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "insert into public.nudges (from_user, to_user) values ($1, $2)", [ana.id, bia.id]);
        await expectDenied(db, "update public.nudges set created_at = now() - interval '1 day'");
        await expectDenied(db, "delete from public.nudges");
      });
      await asAnon(db, () => expectDenied(db, "select public.send_nudge($1)", [bia.id]));
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [ana.email]);
      await asUser(db, ana.id, () => expectDenied(db, "select public.send_nudge($1)", [bia.id]));
    }));

  it("o silêncio é só de quem silencia: quem toca não vê e a resposta não muda", () =>
    withRollback(async (db) => {
      const { ana, bia } = await pair(db);
      const mutes = async () => (await db.query("select * from public.nudge_mutes")).rows.length;
      await asUser(db, bia.id, () => db.query("insert into public.nudge_mutes (muted_until) values ('infinity')"));

      await asUser(db, ana.id, async () => {
        expect(await mutes()).toBe(0);
        expect((await db.query("delete from public.nudge_mutes")).rowCount).toBe(0);
        expect((await db.query("update public.nudge_mutes set muted_until = now()")).rowCount).toBe(0);
        await expectDenied(db, "insert into public.nudge_mutes (user_id, muted_until) values ($1, now())", [bia.id]);
        expect(await send(db, bia.id)).toBe("ok");
      });
      // o mesmo comando que o app usa para trocar o prazo (upsert)
      await asUser(db, bia.id, async () => {
        const changed = await db.query(
          `insert into public.nudge_mutes (user_id, muted_until) values ($1, now())
           on conflict (user_id) do update set user_id = excluded.user_id, muted_until = excluded.muted_until`,
          [bia.id],
        );
        expect(changed.rowCount).toBe(1);
        expect(await mutes()).toBe(1);
      });
      // o servidor consulta o silêncio e os aparelhos com a chave de serviço
      await asServiceRole(db, async () => {
        expect(await mutes()).toBeGreaterThan(0);
        await db.query("select endpoint, p256dh, auth from public.push_subscriptions limit 1");
      });
    }));
});
