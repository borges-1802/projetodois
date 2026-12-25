import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC02 (#18, #19, #22): foto e preferências. O outro vê a foto, mas não troca nem apaga.

const pathOf = (userId: string) => `${userId}/${randomUUID()}.webp`;
const upload = "insert into storage.objects (bucket_id, name) values ('avatars', $1)";
const names = (db: Db) => db.query("select name from storage.objects where bucket_id = 'avatars'").then((r) => r.rows.map((x) => x.name));
const block = (db: Db, email: string) => db.query("update private.allowed_emails set blocked_at = now() where email = $1", [email]);
// o Storage só deixa apagar pela própria API; no teste liberamos para conferir a política
const allowDelete = (db: Db) => db.query("set local storage.allow_delete_query = 'true'");

describe.skipIf(!databaseUrl)("UC02: foto e preferências do perfil", () => {
  it("o bucket é privado, limitado a 500 KB e só aceita WebP", () =>
    withRollback(async (db) => {
      const r = await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'");
      expect(r.rows).toEqual([{ public: false, file_size_limit: "524288", allowed_mime_types: ["image/webp"] }]);
    }));

  it("cada um envia só na própria pasta, com o nome no formato esperado", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      await asUser(db, a.id, async () => {
        await db.query(upload, [pathOf(a.id)]);
        for (const name of [pathOf(b.id), `${a.id}/foto.webp`, `${a.id}/x/${randomUUID()}.webp`, `${randomUUID()}.webp`]) {
          await expectDenied(db, upload, [name]);
        }
      });
    }));

  it("o grupo vê a foto; anônimo e e-mail bloqueado não", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      const path = pathOf(a.id);
      await asUser(db, a.id, () => db.query(upload, [path]));
      await asUser(db, b.id, async () => expect(await names(db)).toContain(path));
      await asAnon(db, async () => expect(await names(db)).toEqual([]));
      await block(db, b.email);
      await asUser(db, b.id, async () => expect(await names(db)).toEqual([]));
    }));

  it("quem saiu do grupo deixa de ver a foto", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      await asUser(db, a.id, () => db.query(upload, [pathOf(a.id)]));
      await db.query("update public.group_members set left_at = now() where user_id = $1", [b.id]);
      await asUser(db, b.id, async () => expect(await names(db)).toEqual([]));
    }));

  it("o outro não apaga nem renomeia a minha foto; eu apago", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      const path = pathOf(a.id);
      await asUser(db, a.id, () => db.query(upload, [path]));
      await allowDelete(db);
      await asUser(db, b.id, async () => {
        expect((await db.query("delete from storage.objects where name = $1", [path])).rowCount).toBe(0);
        expect((await db.query("update storage.objects set name = $1 where name = $2", [pathOf(b.id), path])).rowCount).toBe(0);
      });
      await asUser(db, a.id, async () => {
        expect((await db.query("delete from storage.objects where name = $1", [path])).rowCount).toBe(1);
      });
    }));

  it("o perfil guarda caminho da própria pasta, nunca URL nem a pasta do outro", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      const set = "update public.profiles set avatar_path = $1 where user_id = $2";
      await asUser(db, a.id, async () => {
        expect((await db.query(set, [pathOf(a.id), a.id])).rowCount).toBe(1);
        for (const value of [pathOf(b.id), "https://evil.example/x.webp", `${a.id}/../x.webp`, ""]) {
          await expectDenied(db, set, [value, a.id]);
        }
        expect((await db.query(set, [null, a.id])).rowCount).toBe(1);
      });
      await asUser(db, b.id, async () => expect((await db.query(set, [null, a.id])).rowCount).toBe(0));
    }));

  it("preferências começam ligadas e recusam valor fora do formato", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      const set = "update public.profiles set notification_prefs = $1 where user_id = $2";
      const start = await db.query("select notification_prefs from public.profiles where user_id = $1", [a.id]);
      expect(start.rows[0].notification_prefs).toEqual({ nudges: true, reviews: true });
      await asUser(db, a.id, async () => {
        expect((await db.query(set, [{ nudges: false, reviews: true }, a.id])).rowCount).toBe(1);
        for (const value of ['{"nudges":true}', '{"nudges":1,"reviews":true}', '{"nudges":true,"reviews":true,"x":1}', "[]", "true"]) {
          await expectDenied(db, set, [value, a.id]);
        }
      });
      await asUser(db, b.id, async () => {
        expect((await db.query(set, [{ nudges: true, reviews: true }, a.id])).rowCount).toBe(0);
      });
    }));
});
