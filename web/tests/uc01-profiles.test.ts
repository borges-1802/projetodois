import { randomUUID } from "node:crypto";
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
  type Db,
} from "./db";

// Cria usuário liberado com os metadados que o Google mandaria.
async function createWithMeta(db: Db, label: string, meta: Record<string, unknown>) {
  const email = testEmail(label);
  await allowEmail(db, email);
  const id = randomUUID();
  await db.query(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3)`,
    [id, email, JSON.stringify(meta)],
  );
  return { id, email };
}

const profileOf = (db: Db, id: string) =>
  db.query("select display_name, avatar_url, timezone from public.profiles where user_id = $1", [id]).then((r) => r.rows[0]);

// UC01 (#11): perfil nasce no primeiro login; o grupo vê, só o dono altera.
describe.skipIf(!databaseUrl)("UC01: perfis", () => {
  it("cria o perfil com nome e foto do Google e fuso de São Paulo", () =>
    withRollback(async (db) => {
      const a = await createWithMeta(db, "ana", { full_name: "Ana Souza", avatar_url: "https://lh3.googleusercontent.com/a/x" });
      expect(await profileOf(db, a.id)).toEqual({
        display_name: "Ana Souza",
        avatar_url: "https://lh3.googleusercontent.com/a/x",
        timezone: "America/Sao_Paulo",
      });
    }));

  it("sem nome do Google usa o início do e-mail; nome longo é cortado em 60", () =>
    withRollback(async (db) => {
      const a = await createWithMeta(db, "semnome", { full_name: "   " });
      expect((await profileOf(db, a.id)).display_name).toBe(a.email.split("@")[0]);

      const b = await createWithMeta(db, "longo", { name: "x".repeat(100) });
      expect((await profileOf(db, b.id)).display_name).toHaveLength(60);
    }));

  it("limpa caracteres de controle e espaços do nome vindo do Google", () =>
    withRollback(async (db) => {
      const a = await createWithMeta(db, "ana", { full_name: "  Ana\n\tSouza\u0007  " });
      expect((await profileOf(db, a.id)).display_name).toBe("AnaSouza");
    }));

  it("visitante (anon) não lê perfis", () =>
    withRollback(async (db) => {
      await createAllowedUser(db, "ana");
      await asAnon(db, () => expectDenied(db, "select * from public.profiles"));
    }));

  it("vê o próprio perfil e o do outro do grupo, mas não o de outro grupo", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      const c = await createAllowedUser(db, "caio");
      const g = await db.query("insert into public.study_groups (name) values ('Outro') returning id");
      await db.query("update public.group_members set left_at = now() where user_id = $1", [c.id]);
      await db.query("insert into public.group_members (group_id, user_id) values ($1, $2)", [g.rows[0].id, c.id]);

      await asUser(db, a.id, async () => {
        const seen = await db.query("select user_id from public.profiles where user_id = any($1)", [[a.id, b.id, c.id]]);
        expect(seen.rows.map((r) => r.user_id).sort()).toEqual([a.id, b.id].sort());
      });
    }));

  it("altera o próprio nome, foto e fuso, mas não o perfil do outro", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");

      await asUser(db, a.id, async () => {
        const own = await db.query(
          "update public.profiles set display_name = 'Ana', timezone = 'America/Manaus' where user_id = $1",
          [a.id],
        );
        expect(own.rowCount).toBe(1);

        const other = await db.query("update public.profiles set display_name = 'hackeado' where user_id = $1", [b.id]);
        expect(other.rowCount).toBe(0);
      });

      expect((await profileOf(db, b.id)).display_name).toBe("bia");
    }));

  it("não cria, apaga, troca o dono nem mexe nas datas do perfil", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");

      await asUser(db, a.id, async () => {
        await expectDenied(db, "insert into public.profiles (user_id, display_name) values ($1, 'x')", [b.id]);
        await expectDenied(db, "delete from public.profiles where user_id = $1", [a.id]);
        await expectDenied(db, "update public.profiles set user_id = $1 where user_id = $2", [b.id, a.id]);
        await expectDenied(db, "update public.profiles set created_at = now() where user_id = $1", [a.id]);
        await expectDenied(db, "truncate public.profiles");
      });
    }));

  it("recusa nome vazio, só com espaços, maior que 60 ou com caracteres de controle", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await asUser(db, a.id, async () => {
        const invalid = ["", "   ", "x".repeat(61), "x".repeat(60) + " ".repeat(500), "Ana\nSouza", "Ana\u0007"];
        for (const name of invalid) {
          await expectDenied(db, "update public.profiles set display_name = $1 where user_id = $2", [name, a.id]);
        }
      });
    }));

  it("atualiza updated_at sozinho", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await db.query("update public.profiles set updated_at = '2000-01-01' where user_id = $1", [a.id]);
      await asUser(db, a.id, () =>
        db.query("update public.profiles set display_name = 'Ana' where user_id = $1", [a.id]),
      );
      const r = await db.query("select updated_at > '2000-01-02' as changed from public.profiles where user_id = $1", [a.id]);
      expect(r.rows[0].changed).toBe(true);
    }));

  it("e-mail bloqueado não lê nem altera nenhum perfil", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [a.email]);

      await asUser(db, a.id, async () => {
        const seen = await db.query("select * from public.profiles");
        expect(seen.rowCount).toBe(0);
        const updated = await db.query("update public.profiles set display_name = 'Ana' where user_id = $1", [a.id]);
        expect(updated.rowCount).toBe(0);
      });
    }));
});
