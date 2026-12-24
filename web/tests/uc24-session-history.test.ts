import { describe, expect, it } from "vitest";
import { asAnon, asServiceRole, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC24 (#40, #42): editar, arquivar e restaurar pelas fachadas públicas, e o que o outro pode ver.

const MIN = 60_000;

async function subjectOf(db: Db, userId: string, name = "Álgebra") {
  const sem = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [userId],
  );
  const sub = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, $3) returning id", [
    userId,
    sem.rows[0].id,
    name,
  ]);
  return sub.rows[0].id as string;
}

// Sessão encerrada, com início e fim em minutos atrás.
async function closed(db: Db, userId: string, subjectId: string, startAgo: number, endAgo: number, activeMin = startAgo - endAgo) {
  const r = await db.query(
    `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, active_ms, ended_at)
     values ($1, $2, now() - $3::int * interval '1 minute', now() - $3::int * interval '1 minute', $4,
             now() - $5::int * interval '1 minute')
     returning id`,
    [userId, subjectId, startAgo, activeMin * MIN, endAgo],
  );
  return r.rows[0].id as string;
}

async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  const subject = await subjectOf(db, ana.id);
  // 3 h atrás até 2 h atrás
  const id = await closed(db, ana.id, subject, 180, 120);
  return { ana, bia, subject, id };
}

const row = (db: Db, id: string) =>
  db
    .query("select subject_id, started_at, ended_at, active_ms::int as active_ms, edited_at, archived_at from public.study_sessions where id = $1", [id])
    .then((r) => r.rows[0]);

type Edit = { startAgo?: number; endAgo?: number; pause?: number };

function edit(db: Db, userId: string, id: string, subjectId: string, e: Edit = {}) {
  return asUser(db, userId, async () => {
    const r = await db.query(
      `select public.edit_study_session($1, $2, now() - $3::int * interval '1 minute', now() - $4::int * interval '1 minute', $5) as result`,
      [id, subjectId, e.startAgo ?? null, e.endAgo ?? null, e.pause ?? null],
    );
    return r.rows[0].result as string;
  });
}

const archive = (db: Db, userId: string, id: string, value: boolean) =>
  asUser(db, userId, async () => {
    const r = await db.query("select public.archive_study_session($1, $2) as result", [id, value]);
    return r.rows[0].result as string;
  });

const visibleTo = (db: Db, userId: string, id: string) =>
  asUser(db, userId, () => db.query("select 1 from public.study_sessions where id = $1", [id]).then((r) => r.rowCount));

describe.skipIf(!databaseUrl)("UC24: editar (#40)", () => {
  it("muda horários e pausa, recalcula o tempo e marca a edição", () =>
    withRollback(async (db) => {
      const { ana, subject, id } = await setup(db);
      expect(await edit(db, ana.id, id, subject, { startAgo: 240, endAgo: 120, pause: 30 })).toBe("ok");
      const s = await row(db, id);
      expect(s.active_ms).toBe(90 * MIN);
      expect(s.edited_at).not.toBeNull();
    }));

  it("trocar só a matéria mantém os horários exatos", () =>
    withRollback(async (db) => {
      const { ana, id } = await setup(db);
      const other = await subjectOf(db, ana.id, "Cálculo");
      const before = await row(db, id);
      expect(await edit(db, ana.id, id, other)).toBe("ok");
      const after = await row(db, id);
      expect(after).toMatchObject({ subject_id: other, started_at: before.started_at, ended_at: before.ended_at, active_ms: before.active_ms });
      expect(after.edited_at).not.toBeNull();
    }));

  it("sem mudança nenhuma não marca como editada", () =>
    withRollback(async (db) => {
      const { ana, subject, id } = await setup(db);
      expect(await edit(db, ana.id, id, subject)).toBe("ok");
      expect((await row(db, id)).edited_at).toBeNull();
    }));

  it("mudar só o início mantém a pausa que a sessão já tinha", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const id = await closed(db, ana.id, subject, 600, 540, 45); // 1 h com 15 min de pausa
      expect(await edit(db, ana.id, id, subject, { startAgo: 630 })).toBe("ok");
      expect((await row(db, id)).active_ms).toBe(75 * MIN);
    }));

  it.each([
    ["fim antes do início", { startAgo: 100, endAgo: 120 }, "invalid_time"],
    ["fim no futuro", { endAgo: -5 }, "invalid_time"],
    ["mais de 24 h", { startAgo: 25 * 60 + 120 }, "invalid_time"],
    ["pausa do tamanho da sessão", { pause: 60 }, "invalid_pause"],
    ["pausa negativa", { pause: -1 }, "invalid_pause"],
  ])("recusa %s sem mudar nada", (_name, change, expected) =>
    withRollback(async (db) => {
      const { ana, subject, id } = await setup(db);
      const before = await row(db, id);
      expect(await edit(db, ana.id, id, subject, change)).toBe(expected);
      expect(await row(db, id)).toEqual(before);
    }));

  it("recusa sobreposição, com encerrada ou aberta; encostar pode", () =>
    withRollback(async (db) => {
      const { ana, subject, id } = await setup(db);
      await closed(db, ana.id, subject, 300, 240);
      expect(await edit(db, ana.id, id, subject, { startAgo: 270 })).toBe("overlap");
      expect(await edit(db, ana.id, id, subject, { startAgo: 240 })).toBe("ok");
      await db.query(
        "insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at) values ($1, $2, now() - interval '30 minutes', now() - interval '30 minutes')",
        [ana.id, subject],
      );
      expect(await edit(db, ana.id, id, subject, { endAgo: 10 })).toBe("overlap");
    }));

  it("não troca para matéria do outro nem arquivada", () =>
    withRollback(async (db) => {
      const { ana, bia, id } = await setup(db);
      expect(await edit(db, ana.id, id, await subjectOf(db, bia.id))).toBe("subject_unavailable");
      const old = await subjectOf(db, ana.id, "Antiga");
      await db.query("update public.subjects set archived_at = now() where id = $1", [old]);
      expect(await edit(db, ana.id, id, old)).toBe("subject_unavailable");
    }));

  it("sessão aberta não é editada nem arquivada", () =>
    withRollback(async (db) => {
      const { ana, subject } = await setup(db);
      const r = await db.query(
        "insert into public.study_sessions (user_id, subject_id) values ($1, $2) returning id",
        [ana.id, subject],
      );
      expect(await edit(db, ana.id, r.rows[0].id, subject)).toBe("stale");
      expect(await archive(db, ana.id, r.rows[0].id, true)).toBe("stale");
    }));
});

describe.skipIf(!databaseUrl)("UC24: arquivar e restaurar (#40)", () => {
  it("arquivada some para o outro, continua para o dono e volta ao restaurar", () =>
    withRollback(async (db) => {
      const { ana, bia, id } = await setup(db);
      expect(await visibleTo(db, bia.id, id)).toBe(1);
      expect(await archive(db, ana.id, id, true)).toBe("ok");
      expect(await visibleTo(db, bia.id, id)).toBe(0);
      expect(await visibleTo(db, ana.id, id)).toBe(1);
      expect(await archive(db, ana.id, id, true)).toBe("stale");
      expect(await archive(db, ana.id, id, false)).toBe("ok");
      expect(await visibleTo(db, bia.id, id)).toBe(1);
    }));

  it("arquivada não é editada; restaurar em horário já ocupado é recusado", () =>
    withRollback(async (db) => {
      const { ana, subject, id } = await setup(db);
      await archive(db, ana.id, id, true);
      expect(await edit(db, ana.id, id, subject, { pause: 1 })).toBe("stale");
      await closed(db, ana.id, subject, 170, 130);
      expect(await archive(db, ana.id, id, false)).toBe("overlap");
    }));
});

describe.skipIf(!databaseUrl)("UC24: quem pode (#42)", () => {
  it("o outro do grupo não edita, não arquiva nem restaura", () =>
    withRollback(async (db) => {
      const { ana, bia, id } = await setup(db);
      const theirs = await subjectOf(db, bia.id);
      const before = await row(db, id);
      expect(await edit(db, bia.id, id, theirs, { pause: 5 })).toBe("stale");
      expect(await archive(db, bia.id, id, true)).toBe("stale");
      expect(await row(db, id)).toEqual(before);
      await archive(db, ana.id, id, true);
      expect(await archive(db, bia.id, id, false)).toBe("stale");
    }));

  it("e-mail bloqueado, visitante e chave de serviço são recusados", () =>
    withRollback(async (db) => {
      const { ana, subject, id } = await setup(db);
      const attempt = async () => {
        await expectDenied(db, "select public.edit_study_session($1, $2)", [id, subject]);
        await expectDenied(db, "select public.archive_study_session($1, true)", [id]);
      };
      await asAnon(db, attempt);
      await asServiceRole(db, attempt);
      await db.query("update private.allowed_emails set blocked_at = now() where email = $1", [ana.email]);
      await asUser(db, ana.id, attempt);
      expect((await row(db, id)).archived_at).toBeNull();
    }));

  it("a função de apoio da sobreposição não é chamada pelo app", () =>
    withRollback(async (db) => {
      const { ana, id } = await setup(db);
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "select private.study_session_overlaps($1, $2, now(), now())", [ana.id, id]);
      });
    }));
});
