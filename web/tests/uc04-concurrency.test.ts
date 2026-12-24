import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { createAllowedUser, databaseUrl, sslFor, type Db } from "./db";

// UC04 (#37): duas conexões ao mesmo tempo (duas abas, dois aparelhos). Precisa de dados gravados de verdade,
// porque uma transação não enxerga o que a outra não confirmou; por isso este arquivo grava e apaga no fim.

async function connect() {
  const db = new Client({ connectionString: databaseUrl, ssl: sslFor(databaseUrl) });
  await db.connect();
  return db;
}

// Abre uma transação como a pessoa logada, do jeito que o PostgREST faz.
async function beginAs(db: Db, userId: string) {
  await db.query("begin");
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
}

const result = (db: Db, sql: string, params: unknown[]) => db.query(sql, params).then((r) => r.rows[0].result as string);

// A primeira chamada fica sem confirmar; a segunda espera por ela e só responde depois do commit.
async function race(userId: string, sql: string, params: unknown[]) {
  const [first, second] = [await connect(), await connect()];
  try {
    await beginAs(first, userId);
    await beginAs(second, userId);
    const a = await result(first, sql, params);
    const pending = result(second, sql, params);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await first.query("commit");
    const b = await pending;
    await second.query("commit");
    return [a, b];
  } finally {
    await first.end();
    await second.end();
  }
}

describe.skipIf(!databaseUrl)("UC04: concorrência (#37)", () => {
  it("dois inícios simultâneos: um vence; dois encerramentos simultâneos: um conclui", async () => {
    const admin = await connect();
    let user: { id: string; email: string } | undefined;
    try {
      user = await createAllowedUser(admin, "corrida");
      const sem = await admin.query(
        "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
        [user.id],
      );
      const sub = await admin.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Corrida') returning id", [
        user.id,
        sem.rows[0].id,
      ]);

      expect(await race(user.id, "select public.start_study_session($1) as result", [sub.rows[0].id])).toEqual(["ok", "already_open"]);

      const open = await admin.query("select id from public.study_sessions where user_id = $1", [user.id]);
      expect(open.rowCount).toBe(1);

      expect(await race(user.id, "select public.stop_study_session($1) as result", [open.rows[0].id])).toEqual(["ok", "stale"]);
    } finally {
      if (user) {
        // apagar o usuário leva junto perfil, matérias e sessões
        await admin.query("delete from auth.users where id = $1", [user.id]);
        await admin.query("delete from private.allowed_emails where email = $1", [user.email]);
      }
      await admin.end();
    }
  });
});
