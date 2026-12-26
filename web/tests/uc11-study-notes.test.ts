import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, sslFor, withRollback, type Db } from "./db";

// UC11 (#161): anotação privada em bloco ou sub-bloco, chamando o banco direto, como quem usa a API sem a tela.

const SAVE = "select public.save_study_note($1, $2, $3, $4) as result";
type Result = { status: string; version?: string | null; body?: string };
type Item = { block: string } | { sub: string };

const args = (item: Item, body: string | null, version: string | null = null) => ["block" in item ? item.block : null, "sub" in item ? item.sub : null, body, version];
const save = async (db: Db, item: Item, body: string, version: string | null = null) => (await db.query(SAVE, args(item, body, version))).rows[0].result as Result;
const undo = async (db: Db, plan: string) => (await db.query("select public.undo_plan_import($1) as result", [plan])).rows[0].result as string;
const bodies = async (db: Db) => (await db.query("select body from public.study_notes order by body")).rows.map((row) => row.body);

async function planOf(db: Db, userId: string) {
  const semester = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [userId],
  );
  const subject = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id", [userId, semester.rows[0].id]);
  const plan = { title: "P", blocks: [{ title: "Com itens", subblocks: [{ title: "a" }, { title: "b" }] }, { title: "Sozinho" }] };
  const imported = await asUser(db, userId, () =>
    db.query("select public.import_study_plan($1, $2, $3, false) as result", [randomUUID(), subject.rows[0].id, JSON.stringify(plan)]),
  );
  const id = imported.rows[0].result.plan_id as string;
  const block = await db.query("select id from public.study_blocks where plan_id = $1 and title = 'Sozinho'", [id]);
  const sub = await db.query("select s.id from public.study_subblocks s join public.study_blocks b on b.id = s.block_id where b.plan_id = $1 and s.title = 'a'", [id]);
  return { plan: id, block: { block: block.rows[0].id as string }, sub: { sub: sub.rows[0].id as string } };
}

async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  return { ana, bia, ...(await planOf(db, ana.id)) };
}

describe.skipIf(!databaseUrl)("UC11: anotação de estudo", () => {
  it("cria, altera e apaga de verdade, em bloco e em sub-bloco, uma por item", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        for (const item of [s.block, s.sub]) {
          const first = await save(db, item, "um $x$");
          const second = await save(db, item, "dois", first.version);
          expect([first.status, second.status]).toEqual(["ok", "ok"]);
          expect(second.version).not.toBe(first.version);
          expect(await bodies(db)).toEqual(["dois"]);
          expect(await save(db, item, " \n ", second.version)).toEqual({ status: "ok", version: null });
          expect(await bodies(db)).toEqual([]);
        }
        expect(await save(db, s.sub, "")).toEqual({ status: "ok", version: null });
      });
    }));

  it("tela antiga não sobrescreve: recebe o texto que está valendo; repetir a mesma gravação dá certo", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        const { version: v1 } = await save(db, s.sub, "um");
        const { version: v2 } = await save(db, s.sub, "dois", v1);
        expect(await save(db, s.sub, "antiga", v1)).toEqual({ status: "conflict", body: "dois", version: v2 });
        expect(await save(db, s.sub, "de quem não viu nada")).toEqual({ status: "conflict", body: "dois", version: v2 });
        expect(await save(db, s.sub, "", v1)).toEqual({ status: "conflict", body: "dois", version: v2 });
        expect(await save(db, s.sub, "dois", v1)).toEqual({ status: "ok", version: v2 });
        await save(db, s.sub, "", v2);
        expect(await save(db, s.sub, "voltei", v2)).toEqual({ status: "conflict", body: "", version: null });
        expect(await bodies(db)).toEqual([]);
      });
    }));

  it("a outra pessoa não lê nem grava, mesmo com o plano compartilhado", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, () => save(db, s.sub, "minha"));
      await db.query("update public.study_plans set share_content = true where id = $1", [s.plan]);
      await asUser(db, s.bia.id, async () => {
        expect(await bodies(db)).toEqual([]);
        expect(await save(db, s.sub, "invasão")).toEqual({ status: "unavailable" });
        expect(await save(db, s.block, "invasão")).toEqual({ status: "unavailable" });
      });
      expect(await bodies(db)).toEqual(["minha"]);
    }));

  it("anônimo e e-mail bloqueado não leem nem gravam", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, () => save(db, s.sub, "minha"));
      const denied = async () => expect(((await expectDenied(db, SAVE, args(s.sub, "x"))) as { code?: string }).code).toBe("42501");
      await asAnon(db, async () => {
        await denied();
        await expectDenied(db, "select body from public.study_notes");
      });
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [s.ana.email]);
      await asUser(db, s.ana.id, async () => {
        await denied();
        expect(await bodies(db)).toEqual([]);
      });
    }));

  it("ninguém escreve direto na tabela, nem o dono", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        await save(db, s.sub, "minha");
        await expectDenied(db, "insert into public.study_notes (user_id, block_id, body) values ($1, $2, 'x')", [s.ana.id, s.block.block]);
        await expectDenied(db, "update public.study_notes set body = 'x'");
        await expectDenied(db, "delete from public.study_notes");
      });
    }));

  it("recusa tamanho, caractere e pedido errados, mesmo sem passar pela tela", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        const code = async (values: unknown[]) => ((await expectDenied(db, SAVE, values)) as { code?: string }).code;
        expect(await code(args(s.sub, "a".repeat(10_001)))).toBe("23514");
        expect(await code(args(s.sub, "a\u202eb"))).toBe("23514");
        expect(await code(args(s.sub, null))).toBe("22023");
        expect(await code([null, null, "x", null])).toBe("22023");
        expect(await code([s.block.block, s.sub.sub, "x", null])).toBe("22023");
        expect((await save(db, s.sub, "a".repeat(10_000))).status).toBe("ok");
      });
    }));

  it("com anotação, o desfazer da importação é recusado; apagada, volta a ser possível", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, async () => {
        for (const item of [s.sub, s.block]) {
          const { version } = await save(db, item, "x");
          expect(await undo(db, s.plan)).toBe("has_notes");
          await save(db, item, "", version);
        }
        expect(await undo(db, s.plan)).toBe("ok");
      });
    }));

  it("marcar e desfazer pela data: o desfazer antigo não mexe no item, e a outra pessoa também não", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      const mark = (from: string, to: string, at: string | null = null) =>
        db.query(
          "update public.study_subblocks set status = $3 where id = $1 and status = $2 and ($4::timestamptz is null or updated_at = $4::timestamptz) returning updated_at::text as at",
          [s.sub.sub, from, to, at],
        );
      const at = await asUser(db, s.ana.id, async () => (await mark("pending", "done")).rows[0].at as string);
      await asUser(db, s.bia.id, async () => expect((await mark("done", "pending")).rowCount).toBe(0));
      await asUser(db, s.ana.id, async () => {
        expect((await mark("pending", "done")).rowCount).toBe(0);
        expect((await mark("done", "pending", "2027-01-01T00:00:00Z")).rowCount).toBe(0);
        expect((await mark("done", "pending", at)).rowCount).toBe(1);
      });
    }));

  it("fica fora do Realtime, e excluir a conta leva as anotações junto", () =>
    withRollback(async (db) => {
      const s = await setup(db);
      await asUser(db, s.ana.id, () => save(db, s.sub, "minha"));
      const published = await db.query("select 1 from pg_publication_tables where schemaname = 'public' and tablename = 'study_notes'");
      expect(published.rowCount).toBe(0);
      await db.query("delete from auth.users where id = $1", [s.ana.id]);
      await db.query("set constraints all immediate");
      expect(await bodies(db)).toEqual([]);
    }));
});

// Daqui para baixo grava de verdade e apaga no fim: uma conexão não enxerga o que a outra não confirmou.
describe.skipIf(!databaseUrl)("UC11: anotar ao mesmo tempo que outra coisa", () => {
  const connect = async () => {
    const db = new Client({ connectionString: databaseUrl, ssl: sslFor(databaseUrl) });
    await db.connect();
    return db;
  };

  async function withAccount(fn: (as: <T>(db: Db, work: () => Promise<T>) => Promise<T>, one: Db, two: Db, s: Awaited<ReturnType<typeof planOf>>, again: () => ReturnType<typeof planOf>) => Promise<void>) {
    const [admin, one, two] = await Promise.all([connect(), connect(), connect()]);
    let user: { id: string; email: string } | undefined;
    try {
      const created = (user = await createAllowedUser(admin, "anota"));
      const fresh = async () => {
        await admin.query("begin");
        const plan = await planOf(admin, created.id);
        await admin.query("commit");
        return plan;
      };
      await fn((db, work) => asUser(db, created.id, work), one, two, await fresh(), fresh);
    } finally {
      await Promise.all([one, two].map((db) => db.end()));
      await admin.query("rollback");
      if (user) {
        await admin.query("delete from public.study_notes where user_id = $1", [user.id]);
        await admin.query("delete from public.study_plans where user_id = $1", [user.id]);
        await admin.query("delete from auth.users where id = $1", [user.id]);
        await admin.query("delete from private.allowed_emails where email = $1", [user.email]);
      }
      await admin.end();
    }
  }
  const pause = () => new Promise((resolve) => setTimeout(resolve, 300));
  const begin = (...dbs: Db[]) => Promise.all(dbs.map((db) => db.query("begin")));

  it("anotar e desfazer: quem chega primeiro vence, e a anotação nunca some em silêncio", () =>
    withAccount(async (as, one, two, s, again) => {
      await begin(one, two);
      expect((await as(one, () => save(one, s.sub, "x"))).status).toBe("ok");
      const undoing = as(two, () => undo(two, s.plan));
      await pause();
      await one.query("commit");
      expect(await undoing).toBe("has_notes");
      await two.query("commit");

      const other = await again();
      await begin(one, two);
      expect(await as(one, () => undo(one, other.plan))).toBe("ok");
      const saving = as(two, () => save(two, other.sub, "x"));
      await pause();
      await one.query("commit");
      expect(await saving).toEqual({ status: "unavailable" });
      await two.query("commit");
    }));

  it("duas telas criam a primeira anotação juntas: a segunda recebe o conflito", () =>
    withAccount(async (as, one, two, s) => {
      await begin(one, two);
      const first = await as(one, () => save(one, s.block, "da primeira"));
      const second = as(two, () => save(two, s.block, "da segunda"));
      await pause();
      await one.query("commit");
      expect(await second).toEqual({ status: "conflict", body: "da primeira", version: first.version });
      await two.query("commit");
    }));
});
