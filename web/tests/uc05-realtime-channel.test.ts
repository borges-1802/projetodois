import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { asUser, createAllowedUser, databaseUrl, type Db, withRollback } from "./db";

// UC05 (#46): o canal do status é privado. O Realtime só deixa entrar quem tem leitura em realtime.messages
// para o assunto, então a política e o nome do canal na tela precisam andar juntos.

const source = readFileSync(new URL("../src/components/juntos/live-sides.tsx", import.meta.url), "utf8");
const TOPIC = /\.channel\("([^"]+)",\s*\{\s*config:\s*\{\s*private:\s*true\s*\}\s*\}\)/.exec(source)?.[1];
const POLICY = "join status signals channel";

it("a tela abre o canal do status como privado", () => {
  expect(TOPIC).toBe("status-signals");
});

describe.skipIf(!databaseUrl)("UC05: quem pode entrar no canal (#46)", () => {
  // As partições de realtime.messages são criadas pelo serviço do Realtime, que os testes não sobem: em vez de
  // gravar uma linha, avalia a condição da própria política, com o papel e as claims que o Realtime usa.
  async function canJoin(db: Db, userId: string, topic: string, extension = "broadcast") {
    const policy = await db.query(
      "select qual from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = $1",
      [POLICY],
    );
    expect(policy.rows).toHaveLength(1);
    await db.query("select set_config('realtime.topic', $1, true)", [topic]);
    return asUser(db, userId, async () => {
      const r = await db.query(`select (${policy.rows[0].qual}) as ok from (values ($1::text)) as messages(extension)`, [extension]);
      return r.rows[0].ok as boolean;
    });
  }

  it("só há política de leitura, para authenticated: ninguém publica no canal", () =>
    withRollback(async (db) => {
      const r = await db.query(
        "select policyname, cmd, roles::text[] as roles from pg_policies where schemaname = 'realtime' and tablename = 'messages'",
      );
      expect(r.rows).toEqual([{ policyname: POLICY, cmd: "SELECT", roles: ["authenticated"] }]);
    }));

  it("quem está liberado entra no canal do status, e só nele", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      expect(await canJoin(db, ana.id, "status-signals")).toBe(true);
      expect(await canJoin(db, ana.id, "outro-canal")).toBe(false);
      expect(await canJoin(db, ana.id, "status-signals", "presence")).toBe(false);
    }));

  it("e-mail bloqueado não entra, mesmo com a sessão ainda válida", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [ana.email]);
      expect(await canJoin(db, ana.id, "status-signals")).toBe(false);
    }));

  it("quem saiu do grupo não entra, mesmo com o e-mail ainda liberado", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await db.query("update public.group_members set left_at = now() where user_id = $1", [ana.id]);
      expect(await canJoin(db, ana.id, "status-signals")).toBe(false);
    }));
});
