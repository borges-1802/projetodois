import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { allowEmail, asUser, createAllowedUser, databaseUrl, expectDenied, testEmail, withRollback, type Db } from "./db";

const GOOGLE_PHOTO = "https://lh3.googleusercontent.com/a/ACg8ocJx-abc_123=s96-c";

const profileOf = (db: Db, id: string) =>
  db.query("select avatar_url, timezone from public.profiles where user_id = $1", [id]).then((r) => r.rows[0]);

describe.skipIf(!databaseUrl)("UC02: validação do perfil (#17)", () => {
  it("aceita fusos que existem em pg_timezone_names", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await asUser(db, a.id, async () => {
        for (const tz of ["America/Manaus", "America/Sao_Paulo", "Europe/Lisbon", "UTC"]) {
          const r = await db.query("update public.profiles set timezone = $1 where user_id = $2", [tz, a.id]);
          expect(r.rowCount).toBe(1);
        }
      });
      expect((await profileOf(db, a.id)).timezone).toBe("UTC");
    }));

  it("recusa fuso que não existe, vazio, com outra caixa, com lixo ou longo demais", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await asUser(db, a.id, async () => {
        const invalid = [
          "Marte/Olimpo",
          "",
          "   ",
          "america/sao_paulo", // o valor guardado tem que ser o nome canônico
          "America/Sao_Paulo ",
          "America/Sao_Paulo; drop table public.profiles",
          "UTC+3",
          "x".repeat(65),
        ];
        for (const tz of invalid) {
          await expectDenied(db, "update public.profiles set timezone = $1 where user_id = $2", [tz, a.id]);
        }
        await expectDenied(db, "update public.profiles set timezone = null where user_id = $1", [a.id]);
      });
      expect((await profileOf(db, a.id)).timezone).toBe("America/Sao_Paulo");
    }));

  it("fuso inválido também é recusado para quem não passa pelo RLS (dono do banco)", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await expectDenied(db, "update public.profiles set timezone = 'Marte/Olimpo' where user_id = $1", [a.id]);
    }));

  it("aceita a foto do Google e a remoção da foto", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await asUser(db, a.id, async () => {
        const set = await db.query("update public.profiles set avatar_url = $1 where user_id = $2", [GOOGLE_PHOTO, a.id]);
        expect(set.rowCount).toBe(1);
        const clear = await db.query("update public.profiles set avatar_url = null where user_id = $1", [a.id]);
        expect(clear.rowCount).toBe(1);
      });
      expect((await profileOf(db, a.id)).avatar_url).toBeNull();
    }));

  it("recusa foto de outro domínio, sem https ou com truque no endereço", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await asUser(db, a.id, async () => {
        const invalid = [
          "https://evil.example/x.png",
          "http://lh3.googleusercontent.com/a/x", // sem https
          "HTTP://lh3.googleusercontent.com/a/x",
          "https://lh3.googleusercontent.com.evil.example/a/x", // domínio parecido
          "https://lh3.googleusercontent.com@evil.example/a/x", // usuário na URL: o host real é evil.example
          "https://lh3.googleusercontent.com:444@evil.example/a/x",
          "https://lh3.googleusercontent.com\\@evil.example/a/x",
          "https://evil.example/lh3.googleusercontent.com/a/x",
          "https://evil.example/?u=https://lh3.googleusercontent.com/a/x",
          "https://googleusercontent.com/a/x", // sem o subdomínio lhN
          "//lh3.googleusercontent.com/a/x",
          "https:lh3.googleusercontent.com/a/x",
          "javascript:alert(1)",
          "data:image/png;base64,AAAA",
          "https://lh3.googleusercontent.com/a/x y", // espaço
          "https://lh3.googleusercontent.com/a/x\nhttps://evil.example/",
          "https://lh3.googleusercontent.com/a/x#@evil.example",
          "https://lh3.googleusercontent.com/a/x\n", // quebra de linha no fim
          "https://lh3.googleusercontent.com/a/x\r\n",
          "https://lh3.googleusercontent.com/a/x\t",
          "https://lh3.googleusercontent.com/á", // letra fora do ASCII
          "https://lh3.googleusercontent.com/ａ", // letra de largura total
          "https://lh3.googleusercontent.com/a/x‮", // caractere invisível
          "https://LH3.googleusercontent.com/a/x", // só minúsculas, como o Google manda
          "https://lh3.GOOGLEUSERCONTENT.com/a/x",
          "https://lh333.googleusercontent.com/a/x",
          "https://lh3.googleusercontent.com",
          "",
          "   ",
          GOOGLE_PHOTO + "a".repeat(2100), // maior que 2048
        ];
        for (const url of invalid) {
          await expectDenied(db, "update public.profiles set avatar_url = $1 where user_id = $2", [url, a.id]);
        }
      });
      expect((await profileOf(db, a.id)).avatar_url).toBeNull();
    }), 90_000); // ~90 idas ao banco: no projeto de teste da nuvem passa de 20 s (limite global)

  it("foto inválida também é recusada para quem não passa pelo RLS (dono do banco)", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      await expectDenied(db, "update public.profiles set avatar_url = 'https://evil.example/x.png' where user_id = $1", [a.id]);
    }));

  it("cadastro com foto de outro domínio não trava o login: o perfil nasce sem foto", () =>
    withRollback(async (db) => {
      const email = testEmail("evil");
      await allowEmail(db, email);
      const id = randomUUID();
      await db.query(
        `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
         values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3)`,
        [id, email, JSON.stringify({ full_name: "Evil", avatar_url: "https://evil.example/x.png" })],
      );
      expect(await profileOf(db, id)).toEqual({ avatar_url: null, timezone: "America/Sao_Paulo" });
    }));

  it("cadastro com foto do Google guarda a foto", () =>
    withRollback(async (db) => {
      const email = testEmail("ok");
      await allowEmail(db, email);
      const id = randomUUID();
      await db.query(
        `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
         values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3)`,
        [id, email, JSON.stringify({ full_name: "Ok", avatar_url: GOOGLE_PHOTO })],
      );
      expect((await profileOf(db, id)).avatar_url).toBe(GOOGLE_PHOTO);
    }));

  it("o outro usuário continua sem poder alterar fuso e foto do perfil alheio", () =>
    withRollback(async (db) => {
      const a = await createAllowedUser(db, "ana");
      const b = await createAllowedUser(db, "bia");
      await asUser(db, b.id, async () => {
        const r = await db.query(
          "update public.profiles set timezone = 'America/Manaus', avatar_url = $1 where user_id = $2",
          [GOOGLE_PHOTO, a.id],
        );
        expect(r.rowCount).toBe(0);
      });
      expect(await profileOf(db, a.id)).toEqual({ avatar_url: null, timezone: "America/Sao_Paulo" });
    }));
});
