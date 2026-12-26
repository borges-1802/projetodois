import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, sslFor, withRollback, type Db } from "./db";

// UC41 e UC42 (#134, #137, #138): importar e desfazer, chamando as funções direto, como quem usa a API sem a tela.

const IMPORT = "select public.import_study_plan($1, $2, $3, $4) as result";
const UNDO = "select public.undo_plan_import($1) as result";
type Result = { status: string; plan_id?: string };

async function subjectOf(db: Db, userId: string) {
  const sem = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [userId],
  );
  const subject = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id", [userId, sem.rows[0].id]);
  return { subject: subject.rows[0].id as string, semester: sem.rows[0].id as string };
}

async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  return { ana, bia, ...(await subjectOf(db, ana.id)) };
}

// fictício, com o formato dos planos reais: 10 blocos, 84 itens, seções, fórmulas e blocos sem itens
const BIG = {
  title: "Plano de teste",
  notes: "Método:\n1. ler\n2. fazer",
  blocks: [
    ...Array.from({ length: 9 }, (_, b) => ({
      code: String(b + 1),
      title: `Bloco ${b + 1}`,
      section: b < 5 ? "P1" : "P2",
      priority: "max",
      estimated_minutes: 110,
      materials: "Apostila",
      subblocks: Array.from({ length: b < 3 ? 10 : 9 }, (_, i) => ({
        code: `${b + 1}.${i + 1}`,
        title: `Item $x_{${i}}$`,
        details: "$\\theta \\neq 0$",
        estimated_minutes: 10,
        status: b === 0 ? "done" : b === 1 && i === 0 ? "studying" : "pending",
        optional: i === 8,
      })),
    })),
    { title: "Revisão", counts_progress: false, status: "done" },
  ],
};
const small = (over: object = {}) => ({ title: "P", blocks: [{ title: "B", subblocks: [{ title: "a" }, { title: "b" }] }], ...over });

const run = async (db: Db, subject: string, plan: unknown, keep = false, key: string = randomUUID()) =>
  (await db.query(IMPORT, [key, subject, typeof plan === "string" ? plan : JSON.stringify(plan), keep])).rows[0].result as Result;
const refused = (db: Db, subject: string | null, plan: unknown, keep = false) =>
  expectDenied(db, IMPORT, [randomUUID(), subject, JSON.stringify(plan), keep]) as Promise<Error & { code?: string }>;
const undo = async (db: Db, plan: string | undefined) => (await db.query(UNDO, [plan])).rows[0].result as string;
const count = async (db: Db, table: string, userId: string) => Number((await db.query(`select count(*) from public.${table} where user_id = $1`, [userId])).rows[0].count);
const counts = async (db: Db, userId: string) => [await count(db, "study_plans", userId), await count(db, "study_blocks", userId), await count(db, "study_subblocks", userId)];

describe.skipIf(!databaseUrl)("UC41: importar", () => {
  it("plano novo entra inteiro, na ordem, zerado e sem datas nem horas", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        const result = await run(db, s.subject, BIG);
        expect(result.status).toBe("ok");
        expect(await counts(db, s.ana.id)).toEqual([1, 10, 84]);
        const blocks = (await db.query("select code, title, section, position, status, counts_progress from public.study_blocks order by position")).rows;
        expect(blocks.map((b) => b.title)).toEqual(BIG.blocks.map((b) => b.title));
        expect(blocks.every((b) => b.status === "pending")).toBe(true);
        expect(blocks[9].counts_progress).toBe(false);
        const items = (await db.query("select details, status, started_at, done_at from public.study_subblocks")).rows;
        expect(items.every((i) => i.status === "pending" && i.details === "$\\theta \\neq 0$")).toBe(true);
        expect(await count(db, "study_sessions", s.ana.id)).toBe(0);
      });
    }));

  it("plano em andamento leva os estados, sem datas, e o bloco é calculado", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        await run(db, s.subject, BIG, true);
        const blocks = (await db.query("select status, started_at, done_at from public.study_blocks order by position")).rows;
        expect(blocks.map((b) => b.status).slice(0, 3)).toEqual(["done", "studying", "pending"]);
        expect(blocks[9].status).toBe("done");
        const dated = await db.query("select 1 from public.study_subblocks where started_at is not null or done_at is not null");
        expect(dated.rowCount).toBe(0);
        expect(blocks.every((b) => !b.started_at && !b.done_at)).toBe(true);
      });
    }));

  it("erro no último item não deixa nada gravado", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        const last = { title: "Fim", subblocks: [{ title: "a" }, { title: "" }] };
        expect((await refused(db, s.subject, { ...BIG, blocks: [...BIG.blocks, last] })).code).toBe("23514");
        expect(await counts(db, s.ana.id)).toEqual([0, 0, 0]);
      });
    }));

  it("a mesma prévia duas vezes cria um plano só; desfeita, não volta", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        const key = randomUUID();
        const first = await run(db, s.subject, small(), false, key);
        expect(await run(db, s.subject, small(), false, key)).toEqual(first);
        expect(await count(db, "study_plans", s.ana.id)).toBe(1);
        expect(await undo(db, first.plan_id)).toBe("ok");
        expect(await run(db, s.subject, small(), false, key)).toEqual({ status: "undone" });
      });
    }));

  it("recusa matéria do outro, arquivada ou de semestre arquivado", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      const unavailable = { status: "subject_unavailable" };
      await asUser(db, s.bia.id, async () => expect(await run(db, s.subject, small())).toEqual(unavailable));
      await db.query("update public.subjects set archived_at = now() where id = $1", [s.subject]);
      await asUser(db, s.ana.id, async () => expect(await run(db, s.subject, small())).toEqual(unavailable));
      await db.query("update public.subjects set archived_at = null where id = $1", [s.subject]);
      await db.query("update public.semesters set archived_at = now() where id = $1", [s.semester]);
      await asUser(db, s.ana.id, async () => expect(await run(db, s.subject, small())).toEqual(unavailable));
    }));

  it("recusa formato e tamanho errados, mesmo sem passar pela tela", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        const items = (n: number) => Array.from({ length: n }, () => ({ title: "i" }));
        const bad = [
          small({ user_id: s.bia.id }),
          small({ blocks: [{ title: "B", user_id: s.bia.id }] }),
          small({ blocks: [{ title: "B", subblocks: [{ title: "a", done_at: "2027-01-01" }] }] }),
          small({ blocks: [{ title: "B", subblocks: ["a"] }] }),
          small({ title: 1 }),
          small({ blocks: [] }),
          small({ blocks: {} }),
          { title: "P" },
          [],
          small({ blocks: Array.from({ length: 51 }, () => ({ title: "B" })) }),
          small({ blocks: [{ title: "B", subblocks: items(300) }, { title: "C", subblocks: items(201) }] }),
          small({ notes: "a".repeat(262_144) }),
        ];
        for (const plan of bad) expect((await refused(db, s.subject, plan)).code, JSON.stringify(plan).slice(0, 80)).toBe("22023");
        expect((await refused(db, null, small())).code).toBe("22023");
        // estado só é gravado no plano em andamento; no novo, tudo entra como pendente
        const badStatus = small({ blocks: [{ title: "B", status: "ok" }] });
        expect((await refused(db, s.subject, badStatus, true)).code).toBe("23514");
        for (const plan of [small({ blocks: [{ title: "B", estimated_minutes: 0 }] }), small({ notes: "a".repeat(20_001) })]) {
          expect((await refused(db, s.subject, plan)).code).toBe("23514");
        }
        expect(await counts(db, s.ana.id)).toEqual([0, 0, 0]);
      });
    }));

  it("20 importações por dia, contando as desfeitas; as de ontem não contam", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await db.query("insert into private.plan_imports (user_id, import_key) select $1, gen_random_uuid() from generate_series(1, 20)", [s.ana.id]);
      await asUser(db, s.ana.id, async () => expect(await run(db, s.subject, small())).toEqual({ status: "daily_limit" }));
      await db.query("update private.plan_imports set created_at = created_at - interval '1 day' where user_id = $1", [s.ana.id]);
      await asUser(db, s.ana.id, async () => expect((await run(db, s.subject, small())).status).toBe("ok"));
    }));

  it("100 planos por pessoa", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await db.query("insert into public.study_plans (user_id, subject_id, title) select $1, $2, 'P' from generate_series(1, 100)", [s.ana.id, s.subject]);
      await asUser(db, s.ana.id, async () => expect(await run(db, s.subject, small())).toEqual({ status: "plan_limit" }));
    }));

  it("anônimo e e-mail bloqueado não importam nem desfazem; ninguém lê o registro das importações", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      const plan = await asUser(db, s.ana.id, () => run(db, s.subject, small()));
      const denied = async () => {
        expect((await refused(db, s.subject, small())).code).toBe("42501");
        expect(((await expectDenied(db, UNDO, [plan.plan_id])) as { code?: string }).code).toBe("42501");
        await expectDenied(db, "select * from private.plan_imports");
      };
      await asAnon(db, denied);
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [s.ana.email]);
      await asUser(db, s.ana.id, denied);
    }));
});

describe.skipIf(!databaseUrl)("UC42: desfazer", () => {
  it("sem mexer depois, apaga tudo, mesmo o que chegou concluído; o outro não consegue", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      const plan = await asUser(db, s.ana.id, () => run(db, s.subject, BIG, true));
      await db.query("update public.study_plans set share_content = true where id = $1", [plan.plan_id]);
      await asUser(db, s.bia.id, async () => expect(await undo(db, plan.plan_id)).toBe("unavailable"));
      expect(await counts(db, s.ana.id)).toEqual([1, 10, 84]);
      await asUser(db, s.ana.id, async () => expect(await undo(db, plan.plan_id)).toBe("ok"));
      expect(await counts(db, s.ana.id)).toEqual([0, 0, 0]);
    }));
});

// Daqui para baixo grava de verdade e apaga no fim: updated_at só muda em outra transação, e uma conexão não enxerga
// o que a outra não confirmou.
async function connect() {
  const db = new Client({ connectionString: databaseUrl, ssl: sslFor(databaseUrl) });
  await db.connect();
  return db;
}

async function withAccount(fn: (as: <T>(db: Db, work: () => Promise<T>) => Promise<T>, dbs: { admin: Db; one: Db; two: Db }, ids: { user: string; subject: string }) => Promise<void>) {
  const [admin, one, two] = await Promise.all([connect(), connect(), connect()]);
  let user: { id: string; email: string } | undefined;
  try {
    user = await createAllowedUser(admin, "importa");
    const { subject } = await subjectOf(admin, user.id);
    const id = user.id;
    await fn((db, work) => asUser(db, id, work), { admin, one, two }, { user: id, subject });
  } finally {
    await Promise.all([one, two].map((db) => db.end()));
    if (user) {
      await admin.query("delete from public.study_plans where user_id = $1", [user.id]);
      await admin.query("delete from auth.users where id = $1", [user.id]);
      await admin.query("delete from private.allowed_emails where email = $1", [user.email]);
    }
    await admin.end();
  }
}

const inTransaction = async <T>(db: Db, work: () => Promise<T>) => {
  await db.query("begin");
  const result = await work();
  await db.query("commit");
  return result;
};
const pause = () => new Promise((resolve) => setTimeout(resolve, 300));

describe.skipIf(!databaseUrl)("UC41 e UC42: concorrência", () => {
  it("dois envios da mesma prévia ao mesmo tempo deixam um plano só", () =>
    withAccount(async (as, { admin, one, two }, { user, subject }) => {
      const key = randomUUID();
      await Promise.all([one.query("begin"), two.query("begin")]);
      const first = await as(one, () => run(one, subject, small(), false, key));
      const waiting = as(two, () => run(two, subject, small(), false, key));
      await pause();
      await one.query("commit");
      expect(await waiting).toEqual(first);
      await two.query("commit");
      expect(await count(admin, "study_plans", user)).toBe(1);
    }));

  it("marcar e devolver a pendente já impede desfazer", () =>
    withAccount(async (as, { one }, { subject }) => {
      const plan = await inTransaction(one, () => as(one, () => run(one, subject, small())));
      for (const status of ["done", "pending"]) {
        await inTransaction(one, () => as(one, () => one.query("update public.study_subblocks set status = $1 where title = 'a'", [status])));
      }
      expect(await inTransaction(one, () => as(one, () => undo(one, plan.plan_id)))).toBe("has_progress");
    }));

  it("marcar e desfazer ao mesmo tempo: quem chega primeiro vence, e a marcação nunca some em silêncio", () =>
    withAccount(async (as, { admin, one, two }, { user, subject }) => {
      const mark = (db: Db) => db.query("update public.study_subblocks set status = 'done' where title = 'a'");
      const fresh = () => inTransaction(one, () => as(one, () => run(one, subject, small())));

      // a marcação chega antes: o desfazer espera, vê e recusa
      let plan = await fresh();
      await Promise.all([one.query("begin"), two.query("begin")]);
      await as(one, () => mark(one));
      const undoing = as(two, () => undo(two, plan.plan_id));
      await pause();
      await one.query("commit");
      expect(await undoing).toBe("has_progress");
      await two.query("commit");
      await admin.query("delete from public.study_plans where user_id = $1", [user]);

      // o desfazer chega antes: a marcação espera e não altera nada, então o app sabe que falhou
      plan = await fresh();
      await Promise.all([one.query("begin"), two.query("begin")]);
      expect(await as(one, () => undo(one, plan.plan_id))).toBe("ok");
      const marking = as(two, () => mark(two));
      await pause();
      await one.query("commit");
      expect((await marking).rowCount).toBe(0);
      await two.query("commit");
    }));
});
