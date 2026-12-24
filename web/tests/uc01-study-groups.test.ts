import { describe, expect, it } from "vitest";
import {
  asAnon,
  asUser,
  createAllowedUser,
  databaseUrl,
  expectDenied,
  withRollback,
  type Db,
} from "./db";

async function defaultGroupId(db: Db) {
  const r = await db.query("select id from public.study_groups where is_default");
  return r.rows[0].id as string;
}

// Cria outro grupo (como o administrador faria no painel) e move o usuário para ele.
async function moveToNewGroup(db: Db, userId: string) {
  const g = await db.query("insert into public.study_groups (name) values ('Outro grupo') returning id");
  await db.query("update public.group_members set left_at = now() where user_id = $1", [userId]);
  await db.query("insert into public.group_members (group_id, user_id) values ($1, $2)", [g.rows[0].id, userId]);
  return g.rows[0].id as string;
}

const sharesGroup = (db: Db, other: string) =>
  db.query("select private.shares_group($1) as ok", [other]).then((r) => r.rows[0].ok);

// UC01 (#10): cada um só enxerga o próprio grupo e os membros dele; ninguém mexe em grupos pelo app.
describe.skipIf(!databaseUrl)("UC01: grupo de estudo", () => {
  it("usuário liberado entra sozinho no grupo padrão", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const m = await db.query("select group_id, role, left_at from public.group_members where user_id = $1", [a.id]);
      expect(m.rows).toEqual([{ group_id: await defaultGroupId(db), role: "member", left_at: null }]);
    }));

  it("só existe um grupo padrão", () =>
    withRollback(async (db) => {
      await expectDenied(db, "insert into public.study_groups (name, is_default) values ('Outro', true)");
    }));

  it("visitante (anon) não lê grupos nem membros", () =>
    withRollback(async (db) => {
      await createAllowedUser(db, "ana");
      await asAnon(db, async () => {
        await expectDenied(db, "select * from public.study_groups");
        await expectDenied(db, "select * from public.group_members");
        await expectDenied(db, "select private.shares_group(gen_random_uuid())");
      });
    }));

  it("estudante vê o próprio grupo e o outro membro", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");

      await asUser(db, a.id, async () => {
        const groups = await db.query("select id from public.study_groups");
        expect(groups.rows).toEqual([{ id: await defaultGroupId(db) }]);

        const members = await db.query("select user_id from public.group_members where user_id = any($1)", [[a.id, b.id]]);
        expect(members.rowCount).toBe(2);

        expect(await sharesGroup(db, b.id)).toBe(true);
      });
    }));

  it("estudante não cria, altera nem apaga grupos e membros", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");

      await asUser(db, a.id, async () => {
        await expectDenied(db, "insert into public.study_groups (name) values ('meu grupo')");
        await expectDenied(db, "update public.study_groups set name = 'hackeado'");
        await expectDenied(db, "delete from public.study_groups");
        await expectDenied(db, "update public.group_members set role = 'owner' where user_id = $1", [a.id]);
        await expectDenied(db, "update public.group_members set left_at = now() where user_id = $1", [b.id]);
        await expectDenied(db, "delete from public.group_members");
        await expectDenied(db, "truncate public.group_members");
      });
    }));

  it("quem está em outro grupo não vê nosso grupo nem nossos membros", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const c = await createAllowedUser(db, "caio");
      const otherGroup = await moveToNewGroup(db, c.id);

      await asUser(db, c.id, async () => {
        const groups = await db.query("select id from public.study_groups");
        expect(groups.rows).toEqual([{ id: otherGroup }]);

        const members = await db.query("select user_id from public.group_members where user_id = $1", [a.id]);
        expect(members.rowCount).toBe(0);

        expect(await sharesGroup(db, a.id)).toBe(false);
      });
    }));

  it("quem saiu do grupo perde o acesso na hora", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      await db.query("update public.group_members set left_at = now() where user_id = $1", [b.id]);

      await asUser(db, b.id, async () => {
        const groups = await db.query("select * from public.study_groups");
        expect(groups.rowCount).toBe(0);
        expect(await sharesGroup(db, a.id)).toBe(false);
      });

      await asUser(db, a.id, async () => {
        expect(await sharesGroup(db, b.id)).toBe(false);
      });
    }));

  it("e-mail bloqueado não vê o grupo, mesmo sendo membro", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [a.email]);

      await asUser(db, a.id, async () => {
        const groups = await db.query("select * from public.study_groups");
        expect(groups.rowCount).toBe(0);
        const members = await db.query("select * from public.group_members");
        expect(members.rowCount).toBe(0);
      });
    }));
});
