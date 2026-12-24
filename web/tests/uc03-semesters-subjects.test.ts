import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC03 (#27, #28, #32): semestres e matérias. D10: os dois do grupo leem, só o dono cria, edita e arquiva.
// Ninguém apaga pelo app (D3). Quem não é do grupo, saiu dele ou está bloqueado não lê; dono bloqueado some para o outro.

const CONTROL = "Mat\u0007ria";

async function moveToNewGroup(db: Db, userId: string) {
  const g = await db.query("insert into public.study_groups (name) values ('Outro grupo') returning id");
  await db.query("update public.group_members set left_at = now() where user_id = $1", [userId]);
  await db.query("insert into public.group_members (group_id, user_id) values ($1, $2)", [g.rows[0].id, userId]);
}

const block = (db: Db, email: string) =>
  db.query("update private.allowed_emails set blocked_at = now() where email = $1", [email]);
const unblock = (db: Db, email: string) =>
  db.query("update private.allowed_emails set blocked_at = null where email = $1", [email]);

// Fixtures criadas pelo "administrador" (fora do RLS), com dono explícito.
async function semesterOf(db: Db, userId: string, name = "2027.1") {
  const r = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, $2, '2027-02-01', '2027-06-30') returning id",
    [userId, name],
  );
  return r.rows[0].id as string;
}

async function subjectOf(db: Db, userId: string, semesterId: string, name = "Álgebra linear") {
  const r = await db.query(
    "insert into public.subjects (user_id, semester_id, name) values ($1, $2, $3) returning id",
    [userId, semesterId, name],
  );
  return r.rows[0].id as string;
}

const countSemesters = (db: Db, id: string) =>
  db.query("select 1 from public.semesters where id = $1", [id]).then((r) => r.rowCount);
const countSubjects = (db: Db, id: string) =>
  db.query("select 1 from public.subjects where id = $1", [id]).then((r) => r.rowCount);

describe.skipIf(!databaseUrl)("UC03: semestres (#27)", () => {
  it("o dono cria; o user_id vem da sessão, nunca do cliente", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, ana.id, async () => {
        const r = await db.query(
          "insert into public.semesters (name, starts_on, ends_on) values ('2027.1', '2027-02-01', '2027-06-30') returning user_id, archived_at",
        );
        expect(r.rows).toEqual([{ user_id: ana.id, archived_at: null }]);

        await expectDenied(db, "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, 'X', '2027-02-01', '2027-06-30')", [ana.id]);
        await expectDenied(db, "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, 'X', '2027-02-01', '2027-06-30')", [bia.id]);
      });
    }));

  it("recusa data de fim antes do início, datas absurdas e datas nulas; mesmo dia vale", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        const insert = "insert into public.semesters (name, starts_on, ends_on) values ('S', $1, $2)";
        await expectDenied(db, insert, ["2027-06-30", "2027-02-01"]);
        await expectDenied(db, insert, ["1999-12-31", "2027-02-01"]);
        await expectDenied(db, insert, ["2027-02-01", "2101-01-01"]);
        await expectDenied(db, insert, [null, "2027-02-01"]);
        await expectDenied(db, insert, ["2027-02-01", null]);
        const same = await db.query(insert, ["2027-02-01", "2027-02-01"]);
        expect(same.rowCount).toBe(1);
      });
    }));

  it("recusa nome vazio, só com espaços, com caractere de controle ou com mais de 60", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        const insert = "insert into public.semesters (name, starts_on, ends_on) values ($1, '2027-02-01', '2027-06-30')";
        for (const name of ["", "   ", CONTROL, "a".repeat(61), null]) await expectDenied(db, insert, [name]);
        expect((await db.query(insert, ["a".repeat(60)])).rowCount).toBe(1);
      });
    }));

  it("o dono edita, arquiva e desarquiva; a edição também valida as datas", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const id = await semesterOf(db, ana.id);
      await asUser(db, ana.id, async () => {
        const renamed = await db.query("update public.semesters set name = '2027.2' where id = $1", [id]);
        expect(renamed.rowCount).toBe(1);

        await db.query("update public.semesters set archived_at = now() where id = $1", [id]);
        expect((await db.query("select archived_at from public.semesters where id = $1", [id])).rows[0].archived_at).not.toBeNull();
        await db.query("update public.semesters set archived_at = null where id = $1", [id]);
        expect((await db.query("select archived_at from public.semesters where id = $1", [id])).rows[0].archived_at).toBeNull();

        await expectDenied(db, "update public.semesters set ends_on = '2027-01-01' where id = $1", [id]);
      });
    }));

  it("user_id, id e datas de criação não mudam pelo app", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const id = await semesterOf(db, ana.id);
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "update public.semesters set user_id = $1 where id = $2", [bia.id, id]);
        await expectDenied(db, "update public.semesters set id = gen_random_uuid() where id = $1", [id]);
        await expectDenied(db, "update public.semesters set created_at = now() - interval '1 year' where id = $1", [id]);
        await expectDenied(db, "update public.semesters set updated_at = now() where id = $1", [id]);
      });
    }));

  it("ninguém apaga semestre pelo app, nem o dono (D3: arquivar)", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const id = await semesterOf(db, ana.id);
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "delete from public.semesters where id = $1", [id]);
      });
      expect(await countSemesters(db, id)).toBe(1);
    }));

  it("o outro do grupo lê o semestre, mas não altera, não arquiva e não apaga", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const id = await semesterOf(db, ana.id);
      await asUser(db, bia.id, async () => {
        expect((await db.query("select name from public.semesters where id = $1", [id])).rows).toEqual([{ name: "2027.1" }]);

        const renamed = await db.query("update public.semesters set name = 'invadido' where id = $1", [id]);
        expect(renamed.rowCount).toBe(0);
        const archived = await db.query("update public.semesters set archived_at = now() where id = $1", [id]);
        expect(archived.rowCount).toBe(0);
        await expectDenied(db, "delete from public.semesters where id = $1", [id]);
      });
      const after = await db.query("select name, archived_at from public.semesters where id = $1", [id]);
      expect(after.rows).toEqual([{ name: "2027.1", archived_at: null }]);
    }));

  it("quem está em outro grupo ou saiu do grupo não lê", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const caio = await createAllowedUser(db, "caio");
      const dani = await createAllowedUser(db, "dani");
      const id = await semesterOf(db, ana.id);
      await moveToNewGroup(db, caio.id);
      await db.query("update public.group_members set left_at = now() where user_id = $1", [dani.id]);

      for (const outsider of [caio, dani]) {
        await asUser(db, outsider.id, async () => {
          expect((await db.query("select 1 from public.semesters where id = $1", [id])).rowCount).toBe(0);
        });
      }
    }));

  it("e-mail bloqueado não lê, não cria e não altera; dono bloqueado some para o outro e volta ao desbloquear", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const id = await semesterOf(db, ana.id);

      await block(db, ana.email);
      await asUser(db, ana.id, async () => {
        expect((await db.query("select 1 from public.semesters where id = $1", [id])).rowCount).toBe(0);
        expect((await db.query("update public.semesters set name = 'x' where id = $1", [id])).rowCount).toBe(0);
        await expectDenied(db, "insert into public.semesters (name, starts_on, ends_on) values ('S', '2027-02-01', '2027-06-30')");
      });
      await asUser(db, bia.id, async () => {
        expect((await db.query("select 1 from public.semesters where id = $1", [id])).rowCount).toBe(0);
      });

      await unblock(db, ana.email);
      await asUser(db, bia.id, async () => {
        expect((await db.query("select 1 from public.semesters where id = $1", [id])).rowCount).toBe(1);
      });
    }));

  it("visitante (anon) não lê nem escreve", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await semesterOf(db, ana.id);
      await asAnon(db, async () => {
        await expectDenied(db, "select * from public.semesters");
        await expectDenied(db, "insert into public.semesters (name, starts_on, ends_on) values ('S', '2027-02-01', '2027-06-30')");
      });
    }));

  it("atualiza updated_at sozinho", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const id = await semesterOf(db, ana.id);
      // O gatilho sobrescreve updated_at em todo UPDATE: desliga-se para retroceder a data e religa-se em seguida.
      await db.query("alter table public.semesters disable trigger semesters_set_updated_at");
      await db.query("update public.semesters set updated_at = now() - interval '1 day' where id = $1", [id]);
      await db.query("alter table public.semesters enable trigger semesters_set_updated_at");
      expect((await db.query("select updated_at < now() - interval '1 hour' as old from public.semesters where id = $1", [id])).rows[0].old).toBe(true);
      await asUser(db, ana.id, async () => {
        await db.query("update public.semesters set name = 'novo' where id = $1", [id]);
      });
      const r = await db.query("select updated_at > now() - interval '1 minute' as fresh from public.semesters where id = $1", [id]);
      expect(r.rows[0].fresh).toBe(true);
    }));
});

describe.skipIf(!databaseUrl)("UC03: matérias (#28)", () => {
  it("o dono cria com cor, meta e professor; sem cor usa o cinza padrão; user_id vem da sessão", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const sem = await semesterOf(db, ana.id);
      await asUser(db, ana.id, async () => {
        const full = await db.query(
          `insert into public.subjects (semester_id, name, color, weekly_goal_minutes, teacher)
           values ($1, 'Álgebra linear', '#7dd3fc', 360, 'Prof. Souza') returning user_id, color, weekly_goal_minutes, teacher`,
          [sem],
        );
        expect(full.rows).toEqual([{ user_id: ana.id, color: "#7dd3fc", weekly_goal_minutes: 360, teacher: "Prof. Souza" }]);

        const plain = await db.query("insert into public.subjects (semester_id, name) values ($1, 'Estatística') returning color, weekly_goal_minutes, teacher", [sem]);
        expect(plain.rows).toEqual([{ color: "#cbd5e1", weekly_goal_minutes: null, teacher: null }]);

        await expectDenied(db, "insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'X')", [ana.id, sem]);
      });
    }));

  it("meta: recusa negativa e acima de 7 dias; aceita 0, 10080 e sem meta", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const sem = await semesterOf(db, ana.id);
      await asUser(db, ana.id, async () => {
        const insert = "insert into public.subjects (semester_id, name, weekly_goal_minutes) values ($1, 'M', $2)";
        for (const goal of [-1, -600, 10081]) await expectDenied(db, insert, [sem, goal]);
        for (const goal of [0, 10080, null]) expect((await db.query(insert, [sem, goal])).rowCount).toBe(1);
      });
    }));

  it("cor: só #rrggbb minúsculo", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const sem = await semesterOf(db, ana.id);
      await asUser(db, ana.id, async () => {
        const insert = "insert into public.subjects (semester_id, name, color) values ($1, 'M', $2)";
        for (const color of ["red", "#fff", "#GGGGGG", "#ABCDEF", "", "ffffff", "#ffffff ", "#ffffffff", null, "url(x)"]) {
          await expectDenied(db, insert, [sem, color]);
        }
        expect((await db.query(insert, [sem, "#7dd3fc"])).rowCount).toBe(1);
      });
    }));

  it("nome e professor: recusa vazio, só espaços, caractere de controle e tamanho acima do limite", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const sem = await semesterOf(db, ana.id);
      await asUser(db, ana.id, async () => {
        const insertName = "insert into public.subjects (semester_id, name) values ($1, $2)";
        for (const name of ["", "   ", CONTROL, "a".repeat(81), null]) await expectDenied(db, insertName, [sem, name]);
        expect((await db.query(insertName, [sem, "a".repeat(80)])).rowCount).toBe(1);

        const insertTeacher = "insert into public.subjects (semester_id, name, teacher) values ($1, 'M', $2)";
        for (const teacher of ["", "   ", CONTROL, "p".repeat(81)]) await expectDenied(db, insertTeacher, [sem, teacher]);
        expect((await db.query(insertTeacher, [sem, null])).rowCount).toBe(1);
      });
    }));

  it("ninguém cria matéria em semestre de outro, mesmo vendo esse semestre; nem em semestre que não existe", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const semAna = await semesterOf(db, ana.id);
      await asUser(db, bia.id, async () => {
        expect((await db.query("select 1 from public.semesters where id = $1", [semAna])).rowCount).toBe(1);
        await expectDenied(db, "insert into public.subjects (semester_id, name) values ($1, 'invadida')", [semAna]);
        await expectDenied(db, "insert into public.subjects (semester_id, name) values (gen_random_uuid(), 'sem semestre')");
        await expectDenied(db, "insert into public.subjects (semester_id, name) values (null, 'sem semestre')");
      });
      expect((await db.query("select 1 from public.subjects where name = 'invadida'")).rowCount).toBe(0);
    }));

  it("o dono edita, arquiva e muda de semestre próprio; não muda para semestre alheio", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const sem1 = await semesterOf(db, ana.id, "2027.1");
      const sem2 = await semesterOf(db, ana.id, "2027.2");
      const semBia = await semesterOf(db, bia.id);
      const id = await subjectOf(db, ana.id, sem1);
      await asUser(db, ana.id, async () => {
        expect((await db.query("update public.subjects set name = 'Álgebra II', color = '#5eead4', weekly_goal_minutes = 120, teacher = 'Prof. Lima' where id = $1", [id])).rowCount).toBe(1);
        await db.query("update public.subjects set archived_at = now() where id = $1", [id]);
        await db.query("update public.subjects set archived_at = null where id = $1", [id]);
        expect((await db.query("update public.subjects set semester_id = $1 where id = $2", [sem2, id])).rowCount).toBe(1);

        await expectDenied(db, "update public.subjects set semester_id = $1 where id = $2", [semBia, id]);
        await expectDenied(db, "update public.subjects set weekly_goal_minutes = -5 where id = $1", [id]);
        await expectDenied(db, "update public.subjects set color = 'azul' where id = $1", [id]);
      });
    }));

  it("user_id, id e datas de criação não mudam pelo app; ninguém apaga matéria", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const id = await subjectOf(db, ana.id, await semesterOf(db, ana.id));
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "update public.subjects set user_id = $1 where id = $2", [bia.id, id]);
        await expectDenied(db, "update public.subjects set id = gen_random_uuid() where id = $1", [id]);
        await expectDenied(db, "update public.subjects set created_at = now() - interval '1 year' where id = $1", [id]);
        await expectDenied(db, "delete from public.subjects where id = $1", [id]);
      });
      expect(await countSubjects(db, id)).toBe(1);
    }));

  it("o outro do grupo lê a matéria, mas não altera, não arquiva e não apaga", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const id = await subjectOf(db, ana.id, await semesterOf(db, ana.id));
      await asUser(db, bia.id, async () => {
        expect((await db.query("select name from public.subjects where id = $1", [id])).rows).toEqual([{ name: "Álgebra linear" }]);
        expect((await db.query("update public.subjects set name = 'invadida' where id = $1", [id])).rowCount).toBe(0);
        expect((await db.query("update public.subjects set archived_at = now() where id = $1", [id])).rowCount).toBe(0);
        await expectDenied(db, "delete from public.subjects where id = $1", [id]);
      });
      expect((await db.query("select name, archived_at from public.subjects where id = $1", [id])).rows).toEqual([
        { name: "Álgebra linear", archived_at: null },
      ]);
    }));

  it("quem está em outro grupo ou saiu do grupo não lê", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const caio = await createAllowedUser(db, "caio");
      const dani = await createAllowedUser(db, "dani");
      const id = await subjectOf(db, ana.id, await semesterOf(db, ana.id));
      await moveToNewGroup(db, caio.id);
      await db.query("update public.group_members set left_at = now() where user_id = $1", [dani.id]);

      for (const outsider of [caio, dani]) {
        await asUser(db, outsider.id, async () => {
          expect((await db.query("select 1 from public.subjects where id = $1", [id])).rowCount).toBe(0);
        });
      }
    }));

  it("e-mail bloqueado não lê, não cria e não altera; dono bloqueado some para o outro e volta ao desbloquear", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const sem = await semesterOf(db, ana.id);
      const id = await subjectOf(db, ana.id, sem);

      await block(db, ana.email);
      await asUser(db, ana.id, async () => {
        expect((await db.query("select 1 from public.subjects where id = $1", [id])).rowCount).toBe(0);
        expect((await db.query("update public.subjects set name = 'x' where id = $1", [id])).rowCount).toBe(0);
        await expectDenied(db, "insert into public.subjects (semester_id, name) values ($1, 'nova')", [sem]);
      });
      await asUser(db, bia.id, async () => {
        expect((await db.query("select 1 from public.subjects where id = $1", [id])).rowCount).toBe(0);
      });

      await unblock(db, ana.email);
      await asUser(db, bia.id, async () => {
        expect((await db.query("select 1 from public.subjects where id = $1", [id])).rowCount).toBe(1);
      });
    }));

  it("visitante (anon) não lê nem escreve", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const sem = await semesterOf(db, ana.id);
      await subjectOf(db, ana.id, sem);
      await asAnon(db, async () => {
        await expectDenied(db, "select * from public.subjects");
        await expectDenied(db, "insert into public.subjects (semester_id, name) values ($1, 'X')", [sem]);
      });
    }));

  it("semestre com matéria não pode ser apagado, nem pelo administrador (histórico)", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const sem = await semesterOf(db, ana.id);
      await subjectOf(db, ana.id, sem);
      await expectDenied(db, "delete from public.semesters where id = $1", [sem]);
    }));

  it("apagar o usuário apaga semestres e matérias dele", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const sem = await semesterOf(db, ana.id);
      const id = await subjectOf(db, ana.id, sem);
      await db.query("delete from auth.users where id = $1", [ana.id]);
      expect(await countSemesters(db, sem)).toBe(0);
      expect(await countSubjects(db, id)).toBe(0);
    }));

  it("atualiza updated_at sozinho", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const id = await subjectOf(db, ana.id, await semesterOf(db, ana.id));
      await db.query("alter table public.subjects disable trigger subjects_set_updated_at");
      await db.query("update public.subjects set updated_at = now() - interval '1 day' where id = $1", [id]);
      await db.query("alter table public.subjects enable trigger subjects_set_updated_at");
      expect((await db.query("select updated_at < now() - interval '1 hour' as old from public.subjects where id = $1", [id])).rows[0].old).toBe(true);
      await asUser(db, ana.id, async () => {
        await db.query("update public.subjects set name = 'novo' where id = $1", [id]);
      });
      const r = await db.query("select updated_at > now() - interval '1 minute' as fresh from public.subjects where id = $1", [id]);
      expect(r.rows[0].fresh).toBe(true);
    }));
});

describe.skipIf(!databaseUrl)("UC03: can_read_shared (apoio das políticas)", () => {
  const readable = (db: Db, owner: string | null) =>
    db.query("select private.can_read_shared($1::uuid) as ok", [owner]).then((r) => r.rows[0].ok as boolean);

  it("dono e colega do grupo leem; dono nulo, outro grupo, bloqueado e visitante não", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const caio = await createAllowedUser(db, "caio");
      await moveToNewGroup(db, caio.id);

      await asUser(db, ana.id, async () => {
        expect(await readable(db, ana.id)).toBe(true);
        expect(await readable(db, bia.id)).toBe(true);
        expect(await readable(db, caio.id)).toBe(false);
        expect(await readable(db, null)).toBe(false);
      });
      await block(db, ana.email);
      await asUser(db, ana.id, async () => {
        expect(await readable(db, ana.id)).toBe(false);
        expect(await readable(db, bia.id)).toBe(false);
      });
      await asAnon(db, async () => {
        await expectDenied(db, "select private.can_read_shared($1::uuid)", [ana.id]);
      });
    }));
});
