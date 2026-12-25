import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC26 (#38, #39): preferências e blocos de foco. O banco não deixa a contagem passar do fim do bloco.

const FOCUS = 25 * 60_000;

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

// Bloco de 25 min retomado há `resumed` minutos, com `activeMs` já fechados.
async function openPomodoro(db: Db, userId: string, subjectId: string, resumed: number, activeMs = 0) {
  const r = await db.query(
    `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, active_ms, focus_ms, break_ms)
     values ($1, $2, now() - interval '3 hours', now() - $3::int * interval '1 minute', $4, $5, 300000)
     returning id`,
    [userId, subjectId, resumed, activeMs, FOCUS],
  );
  return r.rows[0].id as string;
}

const run = (db: Db, userId: string, sql: string, params: unknown[]) => asUser(db, userId, () => db.query(sql, params));

// active_ms mais o intervalo até a pausa ou o fim: o que de fato conta.
async function counted(db: Db, id: string) {
  const r = await db.query(
    `select (active_ms + case when paused_at is null then 0
             else extract(epoch from (paused_at - last_resumed_at)) * 1000 end)::int as ms
       from public.study_sessions where id = $1`,
    [id],
  );
  return r.rows[0].ms as number;
}

describe.skipIf(!databaseUrl)("UC26: preferências (#38)", () => {
  it("começa em 25/5 e o início copia os tempos para a sessão", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      await run(db, ana.id, "update public.profiles set pomodoro_focus_min = 50, pomodoro_break_min = 10 where user_id = $1", [ana.id]);
      await run(db, ana.id, "select public.start_study_session($1, true)", [subject]);
      const r = await db.query("select focus_ms::int as focus, break_ms::int as rest from public.study_sessions where user_id = $1", [ana.id]);
      expect(r.rows[0]).toEqual({ focus: 3_000_000, rest: 600_000 });
    }));

  it("recusa valores fora do limite", () =>
    withRollback(async (db) => {
      const { ana } = await setup(db);
      await asUser(db, ana.id, async () => {
        for (const [column, value] of [["pomodoro_focus_min", 0], ["pomodoro_focus_min", 121], ["pomodoro_break_min", 0], ["pomodoro_break_min", 61]]) {
          await expectDenied(db, `update public.profiles set ${column} = $1 where user_id = $2`, [value, ana.id]);
        }
      });
    }));

  it("o outro não altera as preferências, e sem login não inicia", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      const r = await run(db, bia.id, "update public.profiles set pomodoro_focus_min = 1 where user_id = $1", [ana.id]);
      expect(r.rowCount).toBe(0);
      await asAnon(db, async () => {
        await expectDenied(db, "select public.start_study_session($1, true)", [subject]);
      });
    }));
});

describe.skipIf(!databaseUrl)("UC26: blocos de foco (#39)", () => {
  it("pausar depois do fim do bloco grava a pausa no fim do bloco", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openPomodoro(db, ana.id, subject, 40);
      await run(db, ana.id, "select public.pause_study_session($1)", [id]);
      expect(await counted(db, id)).toBe(FOCUS);
    }));

  it("depois da pausa no fim do bloco, retomar abre o bloco seguinte", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await openPomodoro(db, ana.id, subject, 40);
      await run(db, ana.id, "select public.pause_study_session($1)", [id]);
      await run(db, ana.id, "select public.resume_study_session($1)", [id]);
      expect(await counted(db, id)).toBe(FOCUS);
      // o segundo bloco também vence
      await db.query("update public.study_sessions set last_resumed_at = now() - interval '40 minutes' where id = $1", [id]);
      await run(db, ana.id, "select public.pause_study_session($1)", [id]);
      expect(await counted(db, id)).toBe(2 * FOCUS);
    }));

  it("pausa manual no meio do bloco guarda o que já foi feito dele", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      // 10 min já feitos do segundo bloco; retomado há 40, só faltavam 15
      const id = await openPomodoro(db, ana.id, subject, 40, FOCUS + 10 * 60_000);
      await run(db, ana.id, "select public.pause_study_session($1)", [id]);
      expect(await counted(db, id)).toBe(2 * FOCUS);
    }));

  it("encerrar com o bloco vencido conta só o foco, mesmo informando um horário posterior", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      for (const sql of ["select public.stop_study_session($1)", "select public.stop_study_session($1, now() - interval '1 minute')"]) {
        const id = await openPomodoro(db, ana.id, subject, 40);
        await run(db, ana.id, sql, [id]);
        const r = await db.query("select active_ms::int as ms from public.study_sessions where id = $1", [id]);
        expect(r.rows[0].ms).toBe(FOCUS);
      }
    }));

  it("depois do fim do bloco o status é em pausa e o tempo não passa do foco", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      await openPomodoro(db, ana.id, subject, 40);
      const r = await run(db, ana.id, "select state, active_ms::int as ms from public.together_status() where user_id = $1", [ana.id]);
      expect(r.rows[0]).toEqual({ state: "paused", ms: FOCUS });
    }));
});
