import { randomUUID } from "node:crypto";
import { Client } from "pg";

// Utilitários para testar RLS direto no Postgres.
// Cada teste roda dentro de uma transação que é desfeita no fim: o banco de teste não acumula lixo.

export const databaseUrl = process.env.TEST_DATABASE_URL;

export type Db = Client;

// Supabase na nuvem exige SSL; o Supabase local (127.0.0.1) não usa.
function sslFor(url: string | undefined) {
  if (!url || /@(127\.0\.0\.1|localhost)[:/]/.test(url)) return undefined;
  return { rejectUnauthorized: false };
}

export async function withRollback(fn: (db: Db) => Promise<void>) {
  const db = new Client({ connectionString: databaseUrl, ssl: sslFor(databaseUrl) });
  await db.connect();
  try {
    await db.query("begin");
    await fn(db);
  } finally {
    await db.query("rollback").catch(() => {});
    await db.end();
  }
}

export function testEmail(label: string) {
  return `${label}-${randomUUID().slice(0, 8)}@test.local`;
}

export async function allowEmail(db: Db, email: string) {
  await db.query("insert into private.allowed_emails (email) values ($1)", [email]);
}

// Cria um usuário como o Supabase Auth faria (dispara os triggers de auth.users).
export async function createUser(db: Db, email: string, fullName = email.split("@")[0]) {
  const id = randomUUID();
  await db.query(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3, now(), now())`,
    [id, email, JSON.stringify({ full_name: fullName })],
  );
  return id;
}

export async function createAllowedUser(db: Db, label: string) {
  const email = testEmail(label);
  await allowEmail(db, email);
  const id = await createUser(db, email, label);
  return { id, email };
}

// Executa fn como um usuário logado (papel authenticated, auth.uid() = userId),
// do mesmo jeito que o PostgREST faz. Volta para o papel original ao fim.
export async function asUser<T>(db: Db, userId: string, fn: () => Promise<T>): Promise<T> {
  await db.query("savepoint as_user");
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  try {
    return await fn();
  } finally {
    await db.query("reset role");
    await db.query("release savepoint as_user").catch(() => {});
  }
}

export async function asAnon<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  await db.query("savepoint as_anon");
  await db.query("set local role anon");
  await db.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ role: "anon" }),
  ]);
  try {
    return await fn();
  } finally {
    await db.query("reset role");
    await db.query("release savepoint as_anon").catch(() => {});
  }
}

// Espera que a consulta seja recusada pelo banco (permissão negada ou erro de regra).
export async function expectDenied(db: Db, sql: string, params: unknown[] = []) {
  await db.query("savepoint expect_denied");
  try {
    await db.query(sql, params);
  } catch (error) {
    await db.query("rollback to savepoint expect_denied");
    return error as Error;
  }
  await db.query("rollback to savepoint expect_denied");
  throw new Error(`Era para o banco recusar: ${sql}`);
}
