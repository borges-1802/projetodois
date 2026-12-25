import { describe, expect, it } from "vitest";
import { isPlainName, parseSemester, parseSubject } from "@/lib/subjects/schema";
import { allowEmail, asUser, createAllowedUser, createUser, databaseUrl, expectDenied, testEmail, withRollback } from "./db";

// #108: nomes sem controles de direção e com algo que apareça na tela. A mesma regra no Zod e no banco.
// Os caracteres são montados pelo número: escritos no arquivo, seriam invisíveis também aqui.
const cp = (...codes: number[]) => String.fromCodePoint(...codes);

const RLO = cp(0x202e); // inverte o sentido do texto
const ZWSP = cp(0x200b); // espaço de largura zero
const FAMILY = cp(0x1f469, 0x200d, 0x1f467); // emoji composto, unido por U+200D
const HEART = cp(0x2764, 0xfe0f); // emoji com seletor de variação

const REJECTED: [string, string][] = [
  ["inversão de direção no meio", `Cal${RLO}culo`],
  ["isolamento de direção", `Cal${cp(0x2066)}culo${cp(0x2069)}`],
  ["separador de linha", `Cal${cp(0x2028)}culo`],
  ["só espaços de largura zero", ZWSP + ZWSP],
  ["só caracteres invisíveis variados", cp(0x200d, 0x3164, 0x2800, 0x00a0, 0xfeff)],
];

const ACCEPTED: [string, string][] = [
  ["emoji composto", `Turma ${FAMILY}`],
  ["só um emoji com seletor", HEART],
  ["acentos e outro alfabeto", "Cálculo II – αβγ 数学"],
  ["espaço de largura zero no meio de um nome visível", `Cál${ZWSP}culo`],
];

const UUID = "3f2b8c1e-5d4a-4b2c-9e7f-1a2b3c4d5e6f";
const semester = (name: string) => parseSemester({ name, starts_on: "2027-02-01", ends_on: "2027-06-30" });
const subject = (fields: Record<string, string>) =>
  parseSubject({ semester_id: UUID, name: "Cálculo", color: "#cbd5e1", ...fields });

describe("#108: validação dos nomes no servidor", () => {
  it.each(REJECTED)("recusa %s", (_label, name) => {
    expect(semester(name).ok).toBe(false);
    expect(subject({ name }).ok).toBe(false);
    expect(subject({ teacher: name }).ok).toBe(false);
  });

  it.each(ACCEPTED)("aceita %s", (_label, name) => {
    expect(semester(name).ok).toBe(true);
    expect(subject({ name }).ok).toBe(true);
    expect(subject({ teacher: name }).ok).toBe(true);
  });
});

describe.skipIf(!databaseUrl)("#108: a mesma regra no banco", () => {
  const insertSemester = "insert into public.semesters (name, starts_on, ends_on) values ($1, '2027-02-01', '2027-06-30') returning id";

  it("semestre, matéria, professor e nome do perfil recusam o que o servidor recusa", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        const sem = (await db.query(insertSemester, ["2027/1"])).rows[0].id;
        for (const [, name] of REJECTED) {
          await expectDenied(db, insertSemester, [name]);
          await expectDenied(db, "insert into public.subjects (semester_id, name) values ($1, $2)", [sem, name]);
          await expectDenied(db, "insert into public.subjects (semester_id, name, teacher) values ($1, 'M', $2)", [sem, name]);
          await expectDenied(db, "update public.profiles set display_name = $1 where user_id = $2", [name, ana.id]);
        }
        for (const [, name] of ACCEPTED) {
          expect((await db.query(insertSemester, [name])).rowCount).toBe(1);
          expect((await db.query("insert into public.subjects (semester_id, name, teacher) values ($1, $2, $2)", [sem, name])).rowCount).toBe(1);
          expect((await db.query("update public.profiles set display_name = $1 where user_id = $2", [name, ana.id])).rowCount).toBe(1);
        }
      });
    }));

  // Se o servidor e o banco discordassem num caractere, a tela aceitaria e o banco devolveria erro genérico.
  it("servidor e banco concordam em todos os caracteres do Unicode", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const rows = await asUser(db, ana.id, () =>
        db.query(
          `select code from generate_series(1, 1114111) as code
            where code not between 55296 and 57343 and not private.is_plain_name(chr(code))
            order by code`,
        ),
      );
      const inDatabase = rows.rows.map((r) => r.code as number);

      const inServer: number[] = [];
      for (let code = 1; code <= 0x10ffff; code++) {
        if (code >= 0xd800 && code <= 0xdfff) continue;
        // Direto no refinamento do nome: o trim() do Zod não participa da comparação.
        if (!isPlainName(cp(code))) inServer.push(code);
      }
      expect(inDatabase).toEqual(inServer);
    }), 60_000);

  const profileName = async (meta: Record<string, string>) => {
    let found = "";
    await withRollback(async (db) => {
      const email = testEmail("google");
      await allowEmail(db, email);
      const id = await createUser(db, email, meta.full_name);
      found = (await db.query("select display_name from public.profiles where user_id = $1", [id])).rows[0].display_name;
      found = found === email.split("@")[0] ? "(início do e-mail)" : found;
    });
    return found;
  };

  // O nome do Google não passa pelo formulário: é limpo antes de gravar, senão o login falharia.
  it("limpa o nome vindo do Google em vez de travar o cadastro", async () => {
    expect(await profileName({ full_name: `Ana${RLO} Souza` })).toBe("Ana Souza");
    expect(await profileName({ full_name: ZWSP + ZWSP })).toBe("(início do e-mail)");
    expect(await profileName({ full_name: ZWSP.repeat(60) + "Ana" })).toBe("(início do e-mail)");
    expect(await profileName({ full_name: `Ana ${FAMILY}` })).toBe(`Ana ${FAMILY}`);
  });
});
