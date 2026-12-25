import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC41 (fase 2): planos, blocos e sub-blocos. O dono lê tudo e marca; o outro vê o progresso, e o conteúdo só se o
// dono compartilhar; ocultar o progresso dos planos esconde os dois. Ninguém insere pela API (só pela importação),
// então os testes criam os planos como administrador do banco.

const FK = "23503";
const CHECK = "23514";
const DENIED = "42501";

async function subjectOf(db: Db, userId: string) {
  const sem = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [userId],
  );
  const subject = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id", [
    userId,
    sem.rows[0].id,
  ]);
  return subject.rows[0].id as string;
}

const insert = async (db: Db, sql: string, params: unknown[]) => (await db.query(sql, params)).rows[0].id as string;
const planSql = "insert into public.study_plans (user_id, subject_id, title) values ($1, $2, $3) returning id";
const blockSql = "insert into public.study_blocks (user_id, plan_id, position, title) values ($1, $2, $3, $4) returning id";
const subSql = "insert into public.study_subblocks (user_id, block_id, position, title) values ($1, $2, $3, $4) returning id";

// Ana: um plano com um bloco de dois sub-blocos e um bloco sem sub-blocos.
async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  const subAna = await subjectOf(db, ana.id);
  const subBia = await subjectOf(db, bia.id);
  const plan = await insert(db, planSql, [ana.id, subAna, "ALA"]);
  const gauss = await insert(db, blockSql, [ana.id, plan, 1, "Gauss"]);
  const first = await insert(db, subSql, [ana.id, gauss, 1, "Ax = b"]);
  const second = await insert(db, subSql, [ana.id, gauss, 2, "Pivôs"]);
  const review = await insert(db, blockSql, [ana.id, plan, 2, "Revisão"]);
  return { ana, bia, subAna, subBia, plan, gauss, first, second, review };
}

const mark = (db: Db, table: "study_blocks" | "study_subblocks", id: string, status: string) =>
  db.query(`update public.${table} set status = $1 where id = $2`, [status, id]);

const stateOf = async (db: Db, table: "study_blocks" | "study_subblocks", id: string) =>
  (await db.query(`select status, started_at, done_at from public.${table} where id = $1`, [id])).rows[0];

const rowsOf = async (db: Db, userId: string) => {
  const counts = [];
  for (const table of ["study_plans", "study_blocks", "study_subblocks"]) {
    counts.push((await db.query(`select 1 from public.${table} where user_id = $1`, [userId])).rowCount);
  }
  return counts;
};

const progressOf = async (db: Db, userId: string) =>
  (await db.query("select * from public.plan_progress() where user_id = $1", [userId])).rows;

const code = async (db: Db, sql: string, params: unknown[] = []) =>
  ((await expectDenied(db, sql, params)) as { code?: string }).code;

describe.skipIf(!databaseUrl)("UC41: o dono e a integridade", () => {
  it("nem o dono insere, apaga ou altera pela API o que não se edita", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        expect(await rowsOf(db, s.ana.id)).toEqual([1, 2, 2]);
        const denied = [
          `insert into public.study_plans (subject_id, title) values ('${s.subAna}', 'x')`,
          `insert into public.study_blocks (plan_id, position, title) values ('${s.plan}', 3, 'x')`,
          `insert into public.study_subblocks (block_id, position, title) values ('${s.gauss}', 3, 'x')`,
          "update public.study_blocks set title = 'x'",
          "update public.study_subblocks set done_at = now()",
          "delete from public.study_plans",
          "delete from public.study_blocks",
          "delete from public.study_subblocks",
        ];
        for (const sql of denied) expect(await code(db, sql)).toBe(DENIED);
      });
    }));

  it("ninguém pendura plano, bloco ou sub-bloco no que é do outro", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      expect(await code(db, planSql, [s.bia.id, s.subAna, "x"])).toBe(FK);
      expect(await code(db, blockSql, [s.bia.id, s.plan, 3, "x"])).toBe(FK);
      expect(await code(db, subSql, [s.bia.id, s.gauss, 3, "x"])).toBe(FK);
    }));

  it("recusa título vazio ou invisível e caracteres de controle; aceita várias linhas e LaTeX", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      for (const title of ["", "   ", "\u200B", "a\nb", "a\u202Eb", "a".repeat(201)]) {
        expect(await code(db, planSql, [s.ana.id, s.subAna, title])).toBe(CHECK);
      }
      await asUser(db, s.ana.id, async () => {
        const notes = "update public.study_plans set notes = $1 where id = $2";
        for (const value of ["a\u0007b", "a\rb", "a\u2066b", "a".repeat(20001)]) {
          expect(await code(db, notes, [value, s.plan])).toBe(CHECK);
        }
        const text = "Little: $E[N] = XE[T]$\n\tonde $\\lambda < \\mu$";
        expect((await db.query(notes, [text, s.plan])).rowCount).toBe(1);
      });
    }));

  it("apagar a conta leva os planos junto", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await db.query("delete from auth.users where id = $1", [s.ana.id]);
      expect(await rowsOf(db, s.ana.id)).toEqual([0, 0, 0]);
    }));
});

describe.skipIf(!databaseUrl)("UC41: estados de blocos e sub-blocos", () => {
  it("o estado do bloco com sub-blocos é calculado, mesmo que tentem forçar", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        expect((await stateOf(db, "study_blocks", s.gauss)).status).toBe("pending");
        await mark(db, "study_subblocks", s.first, "studying");
        expect((await stateOf(db, "study_blocks", s.gauss)).status).toBe("studying");
        await mark(db, "study_subblocks", s.first, "done");
        expect((await stateOf(db, "study_blocks", s.gauss)).status).toBe("studying");
        await mark(db, "study_subblocks", s.second, "done");
        expect(await stateOf(db, "study_blocks", s.gauss)).toEqual({
          status: "done",
          started_at: expect.any(Date),
          done_at: expect.any(Date),
        });

        await mark(db, "study_blocks", s.gauss, "pending");
        expect((await stateOf(db, "study_blocks", s.gauss)).status).toBe("done");
      });
    }));

  it("bloco sem sub-blocos é marcado pela pessoa, e as datas acompanham", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        const state = () => stateOf(db, "study_blocks", s.review);
        expect(await state()).toEqual({ status: "pending", started_at: null, done_at: null });
        await mark(db, "study_blocks", s.review, "studying");
        expect(await state()).toMatchObject({ status: "studying", started_at: expect.any(Date), done_at: null });
        await mark(db, "study_blocks", s.review, "done");
        expect(await state()).toMatchObject({ status: "done", done_at: expect.any(Date) });
        await mark(db, "study_blocks", s.review, "pending");
        expect(await state()).toEqual({ status: "pending", started_at: null, done_at: null });
      });
    }));

  it("opcional não trava o bloco nem entra na conta; num bloco só de opcionais, conta", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      const optionalSql = "insert into public.study_subblocks (user_id, block_id, position, title, optional) values ($1, $2, $3, $4, true) returning id";
      const extra = await insert(db, optionalSql, [s.ana.id, s.gauss, 3, "Extra"]);
      const challenge = await insert(db, optionalSql, [s.ana.id, s.review, 1, "Desafio"]);
      await asUser(db, s.ana.id, async () => {
        await mark(db, "study_subblocks", extra, "studying");
        expect((await stateOf(db, "study_blocks", s.gauss)).status).toBe("studying");
        await mark(db, "study_subblocks", s.first, "done");
        await mark(db, "study_subblocks", s.second, "done");
        expect((await stateOf(db, "study_blocks", s.gauss)).status).toBe("done");
        expect((await progressOf(db, s.ana.id)).map((r) => [r.block_title, r.status, r.done, r.studying, r.total])).toEqual([
          ["Gauss", "done", 2, 0, 2],
          ["Revisão", "pending", 0, 0, 1],
        ]);
        await mark(db, "study_subblocks", challenge, "done");
        expect((await stateOf(db, "study_blocks", s.review)).status).toBe("done");
      });
    }));

  it("o que já chega estudado mantém o estado, sem inventar datas", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      const blockWith = "insert into public.study_blocks (user_id, plan_id, position, title, status) values ($1, $2, $3, $4, $5) returning id";
      const subWith = "insert into public.study_subblocks (user_id, block_id, position, title, status) values ($1, $2, $3, $4, $5) returning id";
      const undated = (status: string) => ({ status, started_at: null, done_at: null });
      const alone = await insert(db, blockWith, [s.ana.id, s.plan, 3, "Sem sub-blocos", "done"]);
      expect(await stateOf(db, "study_blocks", alone)).toEqual(undated("done"));

      const derived = await insert(db, blockSql, [s.ana.id, s.plan, 4, "Com sub-blocos"]);
      const finished = await insert(db, subWith, [s.ana.id, derived, 1, "Feito", "done"]);
      const half = await insert(db, subWith, [s.ana.id, derived, 2, "Pela metade", "studying"]);
      expect(await stateOf(db, "study_subblocks", finished)).toEqual(undated("done"));
      expect(await stateOf(db, "study_blocks", derived)).toEqual(undated("studying"));

      await asUser(db, s.ana.id, async () => {
        // repetir o mesmo estado não cria data
        await mark(db, "study_subblocks", finished, "done");
        expect(await stateOf(db, "study_subblocks", finished)).toEqual(undated("done"));

        // concluído agora, no app: a conclusão tem data; o começo continua desconhecido
        await mark(db, "study_subblocks", half, "done");
        const concluded = { status: "done", started_at: null, done_at: expect.any(Date) };
        expect(await stateOf(db, "study_subblocks", half)).toEqual(concluded);
        expect(await stateOf(db, "study_blocks", derived)).toEqual(concluded);
      });
    }));

  it("bloco de apoio fica fora do progresso", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await db.query(
        "insert into public.study_blocks (user_id, plan_id, position, title, counts_progress, status) values ($1, $2, 3, 'Apoio', false, 'done')",
        [s.ana.id, s.plan],
      );
      await asUser(db, s.ana.id, async () => {
        expect((await progressOf(db, s.ana.id)).map((r) => r.block_title)).toEqual(["Gauss", "Revisão"]);
      });
    }));
});

describe.skipIf(!databaseUrl)("UC41: o que a outra pessoa vê", () => {
  it("sem compartilhar, vê só o progresso, sem detalhes", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, () => mark(db, "study_subblocks", s.first, "done"));
      await asUser(db, s.bia.id, async () => {
        expect(await rowsOf(db, s.ana.id)).toEqual([0, 0, 0]);
        const rows = await progressOf(db, s.ana.id);
        expect(rows.map((r) => [r.block_title, r.status, r.done, r.studying, r.total])).toEqual([
          ["Gauss", "studying", 1, 0, 2],
          ["Revisão", "pending", 0, 0, 1],
        ]);
        expect(Object.keys(rows[0]).sort()).toEqual(
          ["block_id", "block_position", "block_title", "done", "plan_id", "plan_title", "section", "status", "studying", "subject_id", "total", "user_id"],
        );
      });
    }));

  it("compartilhando o conteúdo, lê mas não altera", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, () => db.query("update public.study_plans set share_content = true where id = $1", [s.plan]));
      await asUser(db, s.bia.id, async () => {
        expect(await rowsOf(db, s.ana.id)).toEqual([1, 2, 2]);
        expect((await db.query("update public.study_plans set title = 'x' where id = $1", [s.plan])).rowCount).toBe(0);
        expect((await mark(db, "study_blocks", s.review, "done")).rowCount).toBe(0);
        expect((await mark(db, "study_subblocks", s.first, "done")).rowCount).toBe(0);
      });
    }));

  it.each([
    ["a categoria progresso dos planos está oculta", "update public.privacy_settings set hide_plan_progress = true where user_id = $1"],
    ["o plano está oculto", "update public.study_plans set is_hidden = true where user_id = $1"],
    ["o plano está arquivado", "update public.study_plans set archived_at = now() where user_id = $1"],
    ["a matéria está arquivada", "update public.subjects set archived_at = now() where user_id = $1"],
    ["o semestre está arquivado", "update public.semesters set archived_at = now() where user_id = $1"],
  ] as const)("quando %s, o outro não vê nada, mesmo compartilhado", (_why, hide) =>
    withRollback(async (db) => {
      const s = await setup(db);
      await db.query("update public.study_plans set share_content = true where id = $1", [s.plan]);
      await db.query(hide, [s.ana.id]);
      await asUser(db, s.bia.id, async () => {
        expect(await rowsOf(db, s.ana.id)).toEqual([0, 0, 0]);
        expect(await progressOf(db, s.ana.id)).toEqual([]);
      });
      await asUser(db, s.ana.id, async () => expect(await rowsOf(db, s.ana.id)).toEqual([1, 2, 2]));
    }),
  );

  it("anônimo, e-mail bloqueado e quem saiu do grupo não leem", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await db.query("update public.study_plans set share_content = true where id = $1", [s.plan]);
      await asAnon(db, async () => {
        for (const table of ["study_plans", "study_blocks", "study_subblocks"]) {
          expect(await code(db, `select 1 from public.${table}`)).toBe(DENIED);
        }
        expect(await code(db, "select * from public.plan_progress()")).toBe(DENIED);
      });

      await db.query("savepoint left_group");
      await db.query("update public.group_members set left_at = now() where user_id = $1", [s.bia.id]);
      await asUser(db, s.bia.id, async () => {
        expect(await rowsOf(db, s.ana.id)).toEqual([0, 0, 0]);
        expect(await progressOf(db, s.ana.id)).toEqual([]);
      });
      await db.query("rollback to savepoint left_group");

      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [s.bia.email]);
      await asUser(db, s.bia.id, async () => {
        expect(await rowsOf(db, s.ana.id)).toEqual([0, 0, 0]);
        expect(await code(db, "select * from public.plan_progress()")).toBe(DENIED);
      });
    }));
});
