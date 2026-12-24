import { describe, expect, it } from "vitest";
import { PRIVACY_COLUMNS } from "@/lib/privacy/settings";
import { asUser, createAllowedUser, databaseUrl, withRollback, type Db } from "./db";

// UC07 (#26): o que está oculto não sai do banco em consulta nenhuma. A escolha é feita como o app faz
// (a própria pessoa, pelo grant), e a leitura é a do outro. Hoje o único dado ocultável é o das sessões (horas).

async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  const sem = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [ana.id],
  );
  const sub = await db.query(
    "insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id",
    [ana.id, sem.rows[0].id],
  );
  const add = async (hoursAgo: number, hidden: boolean) => {
    const r = await db.query(
      `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, active_ms, ended_at, is_hidden)
       values ($1, $2, now() - $3::int * interval '1 hour', now() - $3::int * interval '1 hour', 1800000,
               now() - $3::int * interval '1 hour' + interval '30 minutes', $4)
       returning id`,
      [ana.id, sub.rows[0].id, hoursAgo, hidden],
    );
    return r.rows[0].id as string;
  };
  return { ana, bia, shown: await add(5, false), secret: await add(3, true) };
}

const hide = (db: Db, userId: string, column: string, value: boolean) =>
  asUser(db, userId, () =>
    db.query(`update public.privacy_settings set ${column} = $2 where user_id = $1`, [userId, value]).then((r) => r.rowCount),
  );

// Vários jeitos de chegar no dado: lista, por id, soma, contagem e junção com a matéria (que o outro vê).
async function whatSees(db: Db, viewer: string, owner: string, sessionId: string) {
  return asUser(db, viewer, async () => {
    const one = async (sql: string, params: unknown[]) => Number((await db.query(sql, params)).rows[0].n);
    return {
      list: await one("select count(*) as n from public.study_sessions where user_id = $1", [owner]),
      byId: await one("select count(*) as n from public.study_sessions where id = $1", [sessionId]),
      totalMs: await one("select coalesce(sum(active_ms), 0) as n from public.study_sessions where user_id = $1", [owner]),
      joined: await one(
        "select count(s.id) as n from public.subjects m join public.study_sessions s on s.subject_id = m.id where m.user_id = $1",
        [owner],
      ),
    };
  });
}

const NOTHING = { list: 0, byId: 0, totalMs: 0, joined: 0 };
const ONE = { list: 1, byId: 1, totalMs: 1_800_000, joined: 1 };

describe.skipIf(!databaseUrl)("UC07: ocultar horas (#26)", () => {
  it("o outro vê só o que não está oculto, e nada quando a categoria é ocultada", () =>
    withRollback(async (db) => {
      const { ana, bia, shown } = await setup(db);
      expect(await whatSees(db, bia.id, ana.id, shown)).toEqual(ONE);
      expect(await hide(db, ana.id, "hide_hours", true)).toBe(1);
      expect(await whatSees(db, bia.id, ana.id, shown)).toEqual(NOTHING);
      expect(await hide(db, ana.id, "hide_hours", false)).toBe(1);
      expect(await whatSees(db, bia.id, ana.id, shown)).toEqual(ONE);
    }));

  it("sessão marcada como oculta não volta de jeito nenhum", () =>
    withRollback(async (db) => {
      const { ana, bia, secret } = await setup(db);
      expect(await whatSees(db, bia.id, ana.id, secret)).toEqual({ ...ONE, byId: 0 });
    }));

  it("o dono continua vendo tudo com a categoria oculta", () =>
    withRollback(async (db) => {
      const { ana, secret } = await setup(db);
      await hide(db, ana.id, "hide_hours", true);
      expect(await whatSees(db, ana.id, ana.id, secret)).toEqual({ list: 2, byId: 1, totalMs: 3_600_000, joined: 2 });
    }));

  it.each(PRIVACY_COLUMNS.filter((c) => c !== "hide_hours"))("%s não mexe nas horas", (column) =>
    withRollback(async (db) => {
      const { ana, bia, shown } = await setup(db);
      await hide(db, ana.id, column, true);
      expect(await whatSees(db, bia.id, ana.id, shown)).toEqual(ONE);
    }));

  it("o outro não lê nem muda a escolha, e a dele não revela a sua", () =>
    withRollback(async (db) => {
      const { ana, bia, shown } = await setup(db);
      await hide(db, ana.id, "hide_hours", true);
      await asUser(db, bia.id, async () => {
        const read = await db.query("select * from public.privacy_settings where user_id = $1", [ana.id]);
        expect(read.rowCount).toBe(0);
        const write = await db.query("update public.privacy_settings set hide_hours = false where user_id = $1", [ana.id]);
        expect(write.rowCount).toBe(0);
      });
      expect(await whatSees(db, bia.id, ana.id, shown)).toEqual(NOTHING);
    }));
});
