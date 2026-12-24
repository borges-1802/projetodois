import { describe, expect, it } from "vitest";
import {
  allowEmail,
  asAnon,
  asUser,
  createAllowedUser,
  createUser,
  databaseUrl,
  expectDenied,
  testEmail,
  withRollback,
} from "./db";

const insertUser = `insert into auth.users (id, instance_id, aud, role, email)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1)`;

const hook = (db: Parameters<Parameters<typeof withRollback>[0]>[0], email: string | null) =>
  db
    .query("select private.before_user_created($1) as r", [{ user: { email } }])
    .then((r) => r.rows[0].r);

// UC01 (#9): só e-mails da lista viram usuário, pelo hook e pelo trigger.
describe.skipIf(!databaseUrl)("UC01: bloqueio na criação do usuário", () => {
  it("trigger recusa e-mail fora da lista", () =>
    withRollback(async (db) => {
      const error = await expectDenied(db, insertUser, [testEmail("intruso")]);
      expect(error.message).toContain("email_not_allowed");
    }));

  it("trigger recusa e-mail bloqueado e usuário sem e-mail", () =>
    withRollback(async (db) => {
      const email = testEmail("bloqueado");
      await allowEmail(db, email);
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [email]);

      await expectDenied(db, insertUser, [email]);
      await expectDenied(db, insertUser, [null]);
    }));

  it("trigger aceita e-mail liberado, mesmo com maiúsculas diferentes", () =>
    withRollback(async (db) => {
      const email = testEmail("ana");
      await allowEmail(db, email);
      const id = await createUser(db, email.toUpperCase());
      const user = await db.query("select 1 from auth.users where id = $1", [id]);
      expect(user.rowCount).toBe(1);
    }));

  it("hook recusa com 403 quem está fora da lista, bloqueado ou sem e-mail", () =>
    withRollback(async (db) => {
      expect((await hook(db, testEmail("intruso"))).error.http_code).toBe(403);
      expect((await hook(db, null)).error.http_code).toBe(403);

      const email = testEmail("bloqueado");
      await allowEmail(db, email);
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [email]);
      expect((await hook(db, email)).error.http_code).toBe(403);
    }));

  it("hook aceita e-mail liberado", () =>
    withRollback(async (db) => {
      const email = testEmail("liberado");
      await allowEmail(db, email);
      expect(await hook(db, email)).toEqual({});
    }));

  it("ninguém chama o hook pela API, nem visitante nem estudante", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const call = "select private.before_user_created('{\"user\":{\"email\":\"x@test.local\"}}')";
      await asAnon(db, () => expectDenied(db, call));
      await asUser(db, a.id, () => expectDenied(db, call));
    }));
});
