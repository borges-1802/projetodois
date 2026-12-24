import { describe, expect, it } from "vitest";
import { asAnon, asServiceRole, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC05 (#43, #44, #47): o status que o outro recebe e o sinal que vai pelo Realtime.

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
  return { ana, bia, subject: sub.rows[0].id as string };
}

// 10 minutos ativos, rodando
async function open(db: Db, userId: string, subject: string, hidden = false) {
  const r = await db.query(
    `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, is_hidden)
     values ($1, $2, now() - interval '10 minutes', now() - interval '10 minutes', $3) returning id`,
    [userId, subject, hidden],
  );
  return r.rows[0].id as string;
}

const statusOf = (db: Db, viewer: string, owner: string) =>
  asUser(db, viewer, async () => {
    const r = await db.query(
      "select state, subject_name, active_ms::int as active_ms from public.together_status() where user_id = $1",
      [owner],
    );
    return r.rows[0];
  });

const set = (db: Db, userId: string, column: "hide_status" | "hide_hours", value: boolean) =>
  db.query(`update public.privacy_settings set ${column} = $2 where user_id = $1`, [userId, value]);

// carimbo do último sinal; dentro de uma transação o clock_timestamp continua andando
const signal = (db: Db, userId: string) =>
  db
    .query("select changed_at::text as at from public.status_signals where user_id = $1", [userId])
    .then((r) => (r.rows[0]?.at as string | undefined) ?? null);

const UNAVAILABLE = { state: "unavailable", subject_name: null, active_ms: null };

describe.skipIf(!databaseUrl)("UC05: status (#43, #44)", () => {
  it("acompanha o cronômetro: offline, estudando, em pausa, offline", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      expect(await statusOf(db, bia.id, ana.id)).toEqual({ state: "offline", subject_name: null, active_ms: null });

      const id = await open(db, ana.id, subject);
      const studying = await statusOf(db, bia.id, ana.id);
      expect(studying).toMatchObject({ state: "studying", subject_name: "Álgebra" });
      expect(studying.active_ms).toBeGreaterThanOrEqual(600_000);

      await db.query("update public.study_sessions set paused_at = now() where id = $1", [id]);
      expect(await statusOf(db, bia.id, ana.id)).toEqual({ state: "paused", subject_name: "Álgebra", active_ms: 600_000 });

      await db.query("update public.study_sessions set ended_at = now(), paused_at = null where id = $1", [id]);
      expect((await statusOf(db, bia.id, ana.id)).state).toBe("offline");
    }));

  it("status oculto ou sessão oculta: indisponível, sem matéria nem tempo", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      const id = await open(db, ana.id, subject);
      await set(db, ana.id, "hide_status", true);
      expect(await statusOf(db, bia.id, ana.id)).toEqual(UNAVAILABLE);
      await set(db, ana.id, "hide_status", false);
      await db.query("update public.study_sessions set is_hidden = true where id = $1", [id]);
      expect(await statusOf(db, bia.id, ana.id)).toEqual(UNAVAILABLE);
      // a própria pessoa continua vendo
      expect((await statusOf(db, ana.id, ana.id)).state).toBe("studying");
    }));

  it("horas ocultas: status e matéria, sem tempo", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      await open(db, ana.id, subject);
      await set(db, ana.id, "hide_hours", true);
      expect(await statusOf(db, bia.id, ana.id)).toEqual({ state: "studying", subject_name: "Álgebra", active_ms: null });
      expect((await statusOf(db, ana.id, ana.id)).active_ms).toBeGreaterThanOrEqual(600_000);
    }));

  it("bloqueado some para o outro, e não consulta nada", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      await open(db, ana.id, subject);
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [ana.email]);
      expect(await statusOf(db, bia.id, ana.id)).toEqual(UNAVAILABLE);
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "select * from public.together_status()");
        expect((await db.query("select * from public.status_signals")).rowCount).toBe(0);
      });
    }));

  it("quem está fora do grupo não aparece; visitante e chave de serviço não chamam", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      await open(db, ana.id, subject);
      await db.query("update public.group_members set left_at = now() where user_id = $1", [bia.id]);
      expect(await statusOf(db, bia.id, ana.id)).toBeUndefined();
      await asUser(db, bia.id, async () => {
        expect((await db.query("select * from public.status_signals where user_id = $1", [ana.id])).rowCount).toBe(0);
      });
      const attempt = () => expectDenied(db, "select * from public.together_status()");
      await asAnon(db, attempt);
      await asServiceRole(db, attempt);
    }));
});

describe.skipIf(!databaseUrl)("UC05: sinal do Realtime (#45, #47)", () => {
  it("a tabela do sinal não tem conteúdo e o app não escreve nela", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      await open(db, ana.id, subject);
      const columns = await db.query(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'status_signals' order by 1",
      );
      expect(columns.rows.map((r) => r.column_name)).toEqual(["changed_at", "user_id"]);
      await asUser(db, bia.id, async () => {
        expect((await db.query("select * from public.status_signals where user_id = $1", [ana.id])).rowCount).toBe(1);
        await expectDenied(db, "update public.status_signals set changed_at = now()");
        await expectDenied(db, "delete from public.status_signals");
        await expectDenied(db, "insert into public.status_signals (user_id) values ($1)", [bia.id]);
      });
    }));

  it("sinaliza o cronômetro e a mudança de privacidade", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      expect(await signal(db, ana.id)).toBeNull();
      const id = await open(db, ana.id, subject);
      const started = await signal(db, ana.id);
      expect(started).not.toBeNull();
      await db.query("update public.study_sessions set paused_at = now() where id = $1", [id]);
      const paused = await signal(db, ana.id);
      expect(paused).not.toBe(started);
      await set(db, ana.id, "hide_status", true);
      expect(await signal(db, ana.id)).not.toBe(paused);
    }));

  it("com status oculto ou sessão oculta o cronômetro não sinaliza", () =>
    withRollback(async (db) => {
      const { ana, bia, subject } = await setup(db);
      await set(db, ana.id, "hide_status", true);
      const before = await signal(db, ana.id);
      const id = await open(db, ana.id, subject);
      await db.query("update public.study_sessions set paused_at = now() where id = $1", [id]);
      expect(await signal(db, ana.id)).toBe(before);

      const other = await db.query(
        "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
        [bia.id],
      );
      const sub = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'X') returning id", [
        bia.id,
        other.rows[0].id,
      ]);
      await open(db, bia.id, sub.rows[0].id, true);
      expect(await signal(db, bia.id)).toBeNull();
    }));

  it("a tabela do sinal está na publicação do Realtime, e as sessões não", () =>
    withRollback(async (db) => {
      const r = await db.query(
        "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1",
      );
      expect(r.rows.map((row) => row.tablename)).toEqual(["status_signals"]);
    }));
});
