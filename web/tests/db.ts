import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";

// Utilitários para testar RLS direto no Postgres.
// Cada teste roda dentro de uma transação que é desfeita no fim: o banco de teste não acumula lixo.

export const databaseUrl = process.env.TEST_DATABASE_URL;

export type Db = Client;

// Supabase na nuvem exige SSL e a conexão confere o certificado do servidor com o certificado raiz do
// Supabase (TEST_DATABASE_CA). O Supabase local (127.0.0.1) não usa SSL.
export function sslFor(url: string | undefined, caPath = process.env.TEST_DATABASE_CA) {
  if (!url || /@(127\.0\.0\.1|localhost)[:/]/.test(url)) return undefined;
  if (!caPath) {
    throw new Error(
      "Banco de teste remoto sem certificado: defina TEST_DATABASE_CA com o caminho do certificado raiz " +
        "(Supabase > Project Settings > Database > SSL Configuration > Download certificate).",
    );
  }
  let ca: string;
  try {
    ca = readFileSync(caPath, "utf8");
  } catch {
    throw new Error(`TEST_DATABASE_CA aponta para um arquivo que não pôde ser lido: ${caPath}`);
  }
  return { ca, rejectUnauthorized: true };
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

// Executa fn com um papel do Postgres e as claims do JWT, do mesmo jeito que o PostgREST faz.
// Ao fim, volta ao papel original e apaga as claims: nada "vaza" para o resto do teste.
// Se fn falhar, desfaz até o savepoint para o erro original não ficar escondido.
async function asRole<T>(db: Db, role: string, claims: object, fn: () => Promise<T>): Promise<T> {
  await db.query("savepoint as_role");
  await db.query(`set local role ${role}`);
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
  try {
    const result = await fn();
    await db.query("reset role");
    await db.query("select set_config('request.jwt.claims', '{}', true)");
    await db.query("release savepoint as_role");
    return result;
  } catch (error) {
    await db.query("rollback to savepoint as_role").catch(() => {});
    throw error;
  }
}

// Usuário logado: papel authenticated e auth.uid() = userId.
export function asUser<T>(db: Db, userId: string, fn: () => Promise<T>): Promise<T> {
  return asRole(db, "authenticated", { sub: userId, role: "authenticated" }, fn);
}

// Visitante sem login.
export function asAnon<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  return asRole(db, "anon", { role: "anon" }, fn);
}

// Chave de serviço (só no servidor): ignora o RLS.
export function asServiceRole<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  return asRole(db, "service_role", { role: "service_role" }, fn);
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
