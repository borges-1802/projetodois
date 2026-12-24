import { describe, expect, it } from "vitest";
import {
  allowEmail,
  asAnon,
  asUser,
  createAllowedUser,
  databaseUrl,
  expectDenied,
  testEmail,
  withRollback,
} from "./db";

// UC01 (#8): a lista de e-mails permitidos só é lida pelo banco, nunca pelo cliente.
describe.skipIf(!databaseUrl)("UC01: lista de e-mails permitidos", () => {
  it("confere e-mail sem diferenciar maiúsculas e ignora os bloqueados", () =>
    withRollback(async (db) => {
      const email = testEmail("Ana");
      await allowEmail(db, email);

      const check = (value: string) =>
        db.query("select private.is_email_allowed($1) as ok", [value]).then((r) => r.rows[0].ok);

      expect(await check(email.toUpperCase())).toBe(true);
      expect(await check(testEmail("intruso"))).toBe(false);

      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [email]);
      expect(await check(email)).toBe(false);
    }));

  it("visitante (anon) não lê a lista nem chama a conferência", () =>
    withRollback(async (db) => {
      await asAnon(db, async () => {
        await expectDenied(db, "select * from private.allowed_emails");
        await expectDenied(db, "select private.is_email_allowed('x@test.local')");
        await expectDenied(db, "select public.am_i_allowed()");
      });
    }));

  it("estudante não lê nem altera a lista, mas sabe se ele mesmo está liberado", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await asUser(db, a.id, async () => {
        await expectDenied(db, "select * from private.allowed_emails");
        await expectDenied(db, "insert into private.allowed_emails (email) values ('x@test.local')");
        await expectDenied(db, "update private.allowed_emails set blocked_at = null");
        await expectDenied(db, "delete from private.allowed_emails");
        await expectDenied(db, "select private.is_email_allowed('x@test.local')");

        const me = await db.query("select public.am_i_allowed() as ok");
        expect(me.rows[0].ok).toBe(true);
      });
    }));

  it("e-mail bloqueado perde o acesso na hora, mesmo com sessão aberta", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [a.email]);

      await asUser(db, a.id, async () => {
        const me = await db.query("select public.am_i_allowed() as ok");
        expect(me.rows[0].ok).toBe(false);
      });
    }));
});
