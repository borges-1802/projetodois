import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC04 (#36, #37): sessão esquecida (ajuste do fim e confirmação de 12 h) e a parte da matriz de permissão que
// os outros arquivos não cobrem.

const MIN = 60_000;
const HOUR = 60 * MIN;

async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  const sem = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [ana.id],
  );
  const sub = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id", [
    ana.id,
    sem.rows[0].id,
  ]);
  return { ana, bia, subject: sub.rows[0].id as string };
}

// Sessão aberta com o passado pronto (administrador). Tempos em minutos atrás.
async function openAt(
  db: Db,
  userId: string,
  subjectId: string,
  s: { started: number; resumed?: number; activeMs?: number; paused?: number },
) {
  const r = await db.query(
    `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, active_ms, paused_at)
     values ($1, $2, now() - $3::int * interval '1 minute', now() - $4::int * interval '1 minute', $5,
             now() - $6::int * interval '1 minute')
     returning id`,
    [userId, subjectId, s.started, s.resumed ?? s.started, s.activeMs ?? 0, s.paused ?? null],
  );
  return r.rows[0].id as string;
}

const session = (db: Db, id: string) =>
  db
    .query(
      "select active_ms::int as active_ms, started_at, last_resumed_at, paused_at, ended_at, edited_at from public.study_sessions where id = $1",
      [id],
    )
    .then((r) => r.rows[0]);

// Encerrar como o app faz: pela fachada, com a pessoa logada. `endAgo` = fim informado, em minutos atrás.
function stop(db: Db, userId: string, id: string, options: { endAgo?: number; confirmed?: boolean | null } = {}) {
  return asUser(db, userId, async () => {
    const r = await db.query(
      "select public.stop_study_session($1, now() - $2::int * interval '1 minute', $3) as result",
      [id, options.endAgo ?? null, options.confirmed ?? false],
    );
    return r.rows[0].result as string;
  });
}

describe.skipIf(!databaseUrl)("UC04: ajuste do fim (#36)", () => {
  it("encurta a sessão rodando e marca a edição", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 600 });
      expect(await stop(db, ana.id, id, { endAgo: 480 })).toBe("ok");
      const s = await session(db, id);
      expect(s.active_ms).toBe(2 * HOUR);
      expect(s.ended_at.getTime() - s.started_at.getTime()).toBe(2 * HOUR);
      expect(s.edited_at).not.toBeNull();
    }));

  it("com pausas anteriores, só o último intervalo muda", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      // começou há 5 h, fechou 1 h antes, retomou há 3 h e informa que parou há 2 h
      const id = await openAt(db, ana.id, subject, { started: 300, resumed: 180, activeMs: HOUR });
      expect(await stop(db, ana.id, id, { endAgo: 120 })).toBe("ok");
      expect((await session(db, id)).active_ms).toBe(2 * HOUR);
    }));

  it.each([
    ["antes da última retomada", 200],
    ["no futuro", -5],
  ])("recusa fim %s e não muda nada", (_name, endAgo) =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 300, resumed: 180 });
      const before = await session(db, id);
      expect(await stop(db, ana.id, id, { endAgo })).toBe("invalid_end");
      expect(await session(db, id)).toEqual(before);
    }));

  it("recusa infinity como fim", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 60 });
      await asUser(db, ana.id, async () => {
        for (const value of ["infinity", "-infinity"]) {
          const r = await db.query("select public.stop_study_session($1, $2::timestamptz) as result", [id, value]);
          expect(r.rows[0].result, value).toBe("invalid_end");
        }
      });
    }));

  it("sessão pausada não aceita ajuste; encerra no horário da pausa", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 600, paused: 480 });
      expect(await stop(db, ana.id, id, { endAgo: 500 })).toBe("end_not_allowed");
      const pausedAt = (await session(db, id)).paused_at;
      expect(await stop(db, ana.id, id)).toBe("ok");
      const s = await session(db, id);
      expect(s.ended_at).toEqual(pausedAt);
      expect(s.active_ms).toBe(2 * HOUR);
      expect(s.edited_at).toBeNull();
    }));
});

describe.skipIf(!databaseUrl)("UC04: confirmação após 12 h (#36)", () => {
  it.each([
    ["rodando", {}],
    ["pausada", { paused: 30 }],
  ])("sem confirmar, o banco recusa (%s); confirmando, encerra", (_name, extra) =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 13 * 60, ...extra });
      expect(await stop(db, ana.id, id)).toBe("confirm_required");
      expect(await stop(db, ana.id, id, { confirmed: null })).toBe("confirm_required");
      expect((await session(db, id)).ended_at).toBeNull();
      expect(await stop(db, ana.id, id, { confirmed: true })).toBe("ok");
    }));

  it("informar o fim vale como confirmação", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 13 * 60 });
      expect(await stop(db, ana.id, id, { endAgo: 12 * 60 })).toBe("ok");
      expect((await session(db, id)).active_ms).toBe(HOUR);
    }));

  it("antes de 12 h não pede confirmação", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 11 * 60 });
      expect(await stop(db, ana.id, id)).toBe("ok");
    }));
});

describe.skipIf(!databaseUrl)("UC04: matriz de permissão (#37)", () => {
  it("o outro do grupo não encerra nem ajusta a minha, mesmo confirmando", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 13 * 60 });
      const before = await session(db, id);
      expect(await stop(db, bia.id, id, { confirmed: true })).toBe("stale");
      expect(await stop(db, bia.id, id, { endAgo: 60 })).toBe("stale");
      expect(await session(db, id)).toEqual(before);
    }));

  it("o id de uma sessão já encerrada não muda o fim dela", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 120 });
      expect(await stop(db, ana.id, id)).toBe("ok");
      const closed = await session(db, id);
      expect(await stop(db, ana.id, id, { endAgo: 90 })).toBe("stale");
      expect(await session(db, id)).toEqual(closed);
    }));

  it("e-mail bloqueado e visitante não encerram com os novos parâmetros", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openAt(db, ana.id, subject, { started: 60 });
      const sql = "select public.stop_study_session($1, now(), true)";
      await asAnon(db, async () => {
        await expectDenied(db, sql, [id]);
      });
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [ana.email]);
      await asUser(db, ana.id, async () => {
        await expectDenied(db, sql, [id]);
      });
      expect((await session(db, id)).ended_at).toBeNull();
    }));

  it("funções de sessão: nada para PUBLIC ou anon, e as fachadas públicas são invoker", () =>
    withRollback(async (db) => {
      const r = await db.query(
        `select n.nspname as schema, p.proname as name, p.prosecdef as definer,
                has_function_privilege('anon', p.oid, 'execute') as anon,
                exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as public
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname in ('public', 'private') and (p.proname like '%study_session' or p.proname = 'study_clock')`,
      );
      // seis operações em dois schemas (cronômetro e histórico), mais o study_clock; o stop antigo não sobrou
      expect(r.rows).toHaveLength(13);
      for (const f of r.rows) {
        expect([f.anon, f.public], `${f.schema}.${f.name}`).toEqual([false, false]);
        expect(f.definer, `${f.schema}.${f.name}`).toBe(f.schema === "private");
      }
    }));
});
