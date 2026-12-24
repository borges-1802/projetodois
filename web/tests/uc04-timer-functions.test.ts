import { describe, expect, it } from "vitest";
import { asAnon, asServiceRole, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC04 (#35): funções de iniciar, pausar, retomar e parar, chamadas pelas fachadas públicas como o app faz.
// Os dois inícios ao mesmo tempo são barrados pelo índice único (#33); aqui se confere a tradução do erro.

const MIN = 60_000;

async function subjectOf(db: Db, userId: string) {
  const sem = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [userId],
  );
  const sub = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id", [
    userId,
    sem.rows[0].id,
  ]);
  return { semester: sem.rows[0].id as string, subject: sub.rows[0].id as string };
}

async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  return { ana, bia, a: await subjectOf(db, ana.id), b: await subjectOf(db, bia.id) };
}

type Fn = "start_study_session" | "pause_study_session" | "resume_study_session" | "stop_study_session";

const call = (db: Db, fn: Fn, id: string) => db.query(`select public.${fn}($1) as result`, [id]).then((r) => r.rows[0].result as string);

// Como a pessoa logada.
const run = (db: Db, userId: string, fn: Fn, id: string) => asUser(db, userId, () => call(db, fn, id));

async function sessionsOf(db: Db, userId: string) {
  const r = await db.query(
    `select id, subject_id, active_ms::int as active_ms, started_at, last_resumed_at, paused_at, ended_at, edited_at, source
       from public.study_sessions where user_id = $1 order by created_at, started_at`,
    [userId],
  );
  return r.rows;
}

// Sessão aberta com o passado já pronto (administrador): iniciada há `started` minutos.
async function openAt(db: Db, userId: string, subjectId: string, started: number, resumed = started, activeMs = 0, paused: number | null = null) {
  const r = await db.query(
    `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, active_ms, paused_at)
     values ($1, $2, now() - $3::int * interval '1 minute', now() - $4::int * interval '1 minute', $5,
             now() - $6::int * interval '1 minute')
     returning id`,
    [userId, subjectId, started, resumed, activeMs, paused],
  );
  return r.rows[0].id as string;
}

// O relógio das funções é o real (clock_timestamp), e now() é o começo da transação: a diferença é de segundos.
const near = (value: number, expected: number) => {
  expect(value).toBeGreaterThanOrEqual(expected);
  expect(value).toBeLessThan(expected + MIN);
};

describe.skipIf(!databaseUrl)("UC04: iniciar (#35)", () => {
  it("abre uma sessão própria com os horários do banco", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      expect(await run(db, ana.id, "start_study_session", a.subject)).toBe("ok");
      const [s] = await sessionsOf(db, ana.id);
      expect(s).toMatchObject({ subject_id: a.subject, active_ms: 0, paused_at: null, ended_at: null, source: "timer" });
      expect(s.started_at).toEqual(s.last_resumed_at);
    }));

  it("com sessão aberta, rodando ou pausada, responde already_open e não cria outra", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      await run(db, ana.id, "start_study_session", a.subject);
      expect(await run(db, ana.id, "start_study_session", a.subject)).toBe("already_open");
      const [s] = await sessionsOf(db, ana.id);
      await run(db, ana.id, "pause_study_session", s.id);
      expect(await run(db, ana.id, "start_study_session", a.subject)).toBe("already_open");
      expect(await sessionsOf(db, ana.id)).toHaveLength(1);
    }));

  it("recusa matéria do outro, inexistente, arquivada ou de semestre arquivado", () =>
    withRollback(async (db) => {
      const { ana, a, b } = await setup(db);
      const start = (id: string) => run(db, ana.id, "start_study_session", id);
      expect(await start(b.subject)).toBe("subject_unavailable");
      expect(await start("00000000-0000-0000-0000-000000000000")).toBe("subject_unavailable");

      await db.query("update public.subjects set archived_at = now() where id = $1", [a.subject]);
      expect(await start(a.subject)).toBe("subject_unavailable");

      await db.query("update public.subjects set archived_at = null where id = $1", [a.subject]);
      await db.query("update public.semesters set archived_at = now() where id = $1", [a.semester]);
      expect(await start(a.subject)).toBe("subject_unavailable");
      expect(await sessionsOf(db, ana.id)).toHaveLength(0);
    }));
});

describe.skipIf(!databaseUrl)("UC04: pausar, retomar e parar (#35)", () => {
  it("pausar marca paused_at sem mexer em active_ms", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      const id = await openAt(db, ana.id, a.subject, 30);
      expect(await run(db, ana.id, "pause_study_session", id)).toBe("ok");
      const [s] = await sessionsOf(db, ana.id);
      expect(s.paused_at).not.toBeNull();
      expect(s.active_ms).toBe(0);
    }));

  it("retomar soma só o intervalo até a pausa; o tempo pausado não conta", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      // há 60 min começou, rodou 20 e está pausada há 40
      const id = await openAt(db, ana.id, a.subject, 60, 60, 0, 40);
      expect(await run(db, ana.id, "resume_study_session", id)).toBe("ok");
      const [s] = await sessionsOf(db, ana.id);
      expect(s.active_ms).toBe(20 * MIN);
      expect(s.paused_at).toBeNull();
      expect(s.last_resumed_at.getTime()).toBeGreaterThan(s.started_at.getTime());
    }));

  it("parar rodando encerra agora e fecha o total", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      const id = await openAt(db, ana.id, a.subject, 60, 30, 10 * MIN);
      expect(await run(db, ana.id, "stop_study_session", id)).toBe("ok");
      const [s] = await sessionsOf(db, ana.id);
      expect(s.ended_at).not.toBeNull();
      expect(s.edited_at).toBeNull();
      near(s.active_ms, 40 * MIN);
    }));

  it("parar pausada encerra em paused_at, não agora", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      const id = await openAt(db, ana.id, a.subject, 60, 50, 5 * MIN, 30);
      const before = await sessionsOf(db, ana.id);
      expect(await run(db, ana.id, "stop_study_session", id)).toBe("ok");
      const [s] = await sessionsOf(db, ana.id);
      expect(s.ended_at).toEqual(before[0].paused_at);
      expect(s.paused_at).toBeNull();
      expect(s.active_ms).toBe(25 * MIN);
    }));

  it("um ciclo completo termina com o total dentro do decorrido", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      await run(db, ana.id, "start_study_session", a.subject);
      const [{ id }] = await sessionsOf(db, ana.id);
      for (const fn of ["pause_study_session", "resume_study_session", "pause_study_session", "resume_study_session", "stop_study_session"] as const) {
        expect(await run(db, ana.id, fn, id), fn).toBe("ok");
      }
      const [s] = await sessionsOf(db, ana.id);
      expect(s.active_ms).toBeLessThanOrEqual(s.ended_at.getTime() - s.started_at.getTime() + 1);
      expect(await run(db, ana.id, "start_study_session", a.subject)).toBe("ok");
    }));

  it("estado errado responde stale e nada muda", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      const id = await openAt(db, ana.id, a.subject, 30);
      expect(await run(db, ana.id, "resume_study_session", id)).toBe("stale");
      await run(db, ana.id, "pause_study_session", id);
      expect(await run(db, ana.id, "pause_study_session", id)).toBe("stale");
      await run(db, ana.id, "stop_study_session", id);
      const closed = await sessionsOf(db, ana.id);
      for (const fn of ["pause_study_session", "resume_study_session", "stop_study_session"] as const) {
        expect(await run(db, ana.id, fn, id), fn).toBe("stale");
      }
      expect(await sessionsOf(db, ana.id)).toEqual(closed);
    }));

  it("o id de uma sessão antiga não atinge a sessão nova", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      const old = await openAt(db, ana.id, a.subject, 30);
      await run(db, ana.id, "stop_study_session", old);
      await run(db, ana.id, "start_study_session", a.subject);
      for (const fn of ["pause_study_session", "resume_study_session", "stop_study_session"] as const) {
        expect(await run(db, ana.id, fn, old), fn).toBe("stale");
      }
      const open = (await sessionsOf(db, ana.id)).filter((s) => s.ended_at === null);
      expect(open).toHaveLength(1);
      expect(open[0].paused_at).toBeNull();
    }));

  it("matéria arquivada com sessão aberta: ainda dá para pausar, retomar e encerrar", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      const id = await openAt(db, ana.id, a.subject, 30);
      await db.query("update public.subjects set archived_at = now() where id = $1", [a.subject]);
      for (const fn of ["pause_study_session", "resume_study_session", "stop_study_session"] as const) {
        expect(await run(db, ana.id, fn, id), fn).toBe("ok");
      }
    }));
});

describe.skipIf(!databaseUrl)("UC04: quem pode chamar (#35)", () => {
  it("o outro do grupo não pausa, retoma nem encerra a sessão alheia", () =>
    withRollback(async (db) => {
      const { ana, bia, a } = await setup(db);
      const id = await openAt(db, ana.id, a.subject, 30);
      const before = await sessionsOf(db, ana.id);
      for (const fn of ["pause_study_session", "resume_study_session", "stop_study_session"] as const) {
        expect(await run(db, bia.id, fn, id), fn).toBe("stale");
      }
      expect(await sessionsOf(db, ana.id)).toEqual(before);
    }));

  it("e-mail bloqueado é recusado em todas", () =>
    withRollback(async (db) => {
      const { ana, a } = await setup(db);
      const id = await openAt(db, ana.id, a.subject, 30);
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [ana.email]);
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "select public.start_study_session($1)", [a.subject]);
        for (const fn of ["pause_study_session", "resume_study_session", "stop_study_session"]) {
          await expectDenied(db, `select public.${fn}($1)`, [id]);
        }
      });
      const [s] = await sessionsOf(db, ana.id);
      expect(s.ended_at).toBeNull();
      expect(s.paused_at).toBeNull();
    }));

  it("visitante e chave de serviço não executam as funções", () =>
    withRollback(async (db) => {
      const { a } = await setup(db);
      const attempt = async () => {
        for (const schema of ["public", "private"]) {
          for (const fn of ["start_study_session", "pause_study_session", "resume_study_session", "stop_study_session"]) {
            await expectDenied(db, `select ${schema}.${fn}($1)`, [a.subject]);
          }
        }
        await expectDenied(db, "select public.study_clock()");
      };
      await asAnon(db, attempt);
      await asServiceRole(db, attempt);
    }));

  it("study_clock devolve o horário do banco para quem está logado", () =>
    withRollback(async (db) => {
      const { ana } = await setup(db);
      await asUser(db, ana.id, async () => {
        const r = await db.query("select public.study_clock() >= now() as ok");
        expect(r.rows[0].ok).toBe(true);
      });
    }));
});
