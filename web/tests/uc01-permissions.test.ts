import { describe, expect, it } from "vitest";
import {
  asServiceRole,
  asUser,
  createAllowedUser,
  databaseUrl,
  expectDenied,
  withRollback,
} from "./db";

const tables = ["public.profiles", "public.study_groups", "public.group_members"];

// UC01: permissões que não dependem de uma tabela só.
describe.skipIf(!databaseUrl)("UC01: permissões gerais", () => {
  it("chave de serviço lê e altera as tabelas, mas não trunca", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");

      await asServiceRole(db, async () => {
        for (const table of tables) {
          await db.query(`select * from ${table} limit 1`);
          await expectDenied(db, `truncate ${table}`);
        }
        const updated = await db.query("update public.profiles set display_name = 'Ana' where user_id = $1", [a.id]);
        expect(updated.rowCount).toBe(1);
      });
    }));

  it("visitante e estudante não executam funções de gatilho", () =>
    withRollback(async (db) => {
      const r = await db.query(
        `select p.oid::regprocedure::text as fn
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private')
           and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
           and (has_function_privilege('anon', p.oid, 'execute')
             or has_function_privilege('authenticated', p.oid, 'execute'))`,
      );
      expect(r.rows).toEqual([]);
    }));

  it("a identidade do teste não vaza depois de asUser", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await asUser(db, a.id, async () => {
        const inside = await db.query("select auth.uid() as uid");
        expect(inside.rows[0].uid).toBe(a.id);
      });
      const after = await db.query("select auth.uid() as uid, current_user as role");
      expect(after.rows[0].uid).toBeNull();
      expect(after.rows[0].role).not.toBe("authenticated");
    }));
});
