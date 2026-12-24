import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC04: sessões de estudo. #33: integridade, uma sessão aberta por pessoa, acesso mínimo (só `is_hidden` muda
// pelo app) e isolamento. #34: o outro lê as horas encerradas, respeitando a ocultação. As funções de iniciar,
// pausar, retomar e parar (#35) têm os próprios testes no PR delas.

const MIN = 60_000;

type Who = { id: string; email: string };

async function semesterOf(db: Db, userId: string) {
  const r = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [userId],
  );
  return r.rows[0].id as string;
}

async function subjectOf(db: Db, userId: string) {
  const sem = await semesterOf(db, userId);
  const r = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id", [userId, sem]);
  return r.rows[0].id as string;
}

type Shape = {
  startedAgo?: number; // minutos atrás
  resumedAgo?: number;
  activeMs?: number;
  pausedAgo?: number | null;
  endedAgo?: number | null;
  source?: string;
  isHidden?: boolean | null;
};

// Cria a sessão como "administrador" (fora do RLS), com os instantes relativos a now() (constante na transação).
async function insertSession(db: Db, userId: string, subjectId: string, s: Shape = {}) {
  const startedAgo = s.startedAgo ?? 60;
  const r = await db.query(
    `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, active_ms, paused_at, ended_at, source, is_hidden)
     values ($1, $2,
       now() - $3::int * interval '1 minute',
       now() - $4::int * interval '1 minute',
       $5::bigint,
       now() - $6::int * interval '1 minute',
       now() - $7::int * interval '1 minute',
       $8,
       coalesce($9::boolean, false))
     returning id`,
    [userId, subjectId, startedAgo, s.resumedAgo ?? startedAgo, s.activeMs ?? 0, s.pausedAgo ?? null, s.endedAgo ?? null, s.source ?? "timer", s.isHidden ?? false],
  );
  return r.rows[0].id as string;
}

async function setup(db: Db) {
  const ana = await createAllowedUser(db, "ana");
  const bia = await createAllowedUser(db, "bia");
  return { ana, bia, subAna: await subjectOf(db, ana.id), subBia: await subjectOf(db, bia.id) };
}

async function code(db: Db, sql: string, params: unknown[] = []) {
  return ((await expectDenied(db, sql, params)) as { code?: string }).code;
}

const block = (db: Db, who: Who) => db.query("update private.allowed_emails set blocked_at = now() where email = $1", [who.email]);
const unblock = (db: Db, who: Who) => db.query("update private.allowed_emails set blocked_at = null where email = $1", [who.email]);
const visible = (db: Db, id: string) => db.query("select 1 from public.study_sessions where id = $1", [id]).then((r) => r.rowCount);

describe.skipIf(!databaseUrl)("UC04: uma sessão aberta por pessoa (#33)", () => {
  it("a segunda sessão aberta da mesma pessoa é recusada pelo índice único", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      await insertSession(db, ana.id, subAna);
      expect(await code(db, "insert into public.study_sessions (user_id, subject_id) values ($1, $2)", [ana.id, subAna])).toBe("23505");
    }));

  it("recusa também com matéria diferente, e mesmo com a primeira pausada", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const other = await subjectOf(db, ana.id);
      await insertSession(db, ana.id, subAna, { startedAgo: 30, pausedAgo: 10 });
      expect(await code(db, "insert into public.study_sessions (user_id, subject_id) values ($1, $2)", [ana.id, other])).toBe("23505");
    }));

  it("depois de encerrar, a pessoa pode abrir outra; sessões encerradas se acumulam", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const first = await insertSession(db, ana.id, subAna, { startedAgo: 90, endedAgo: 60, activeMs: 30 * MIN });
      await insertSession(db, ana.id, subAna, { startedAgo: 40, endedAgo: 20, activeMs: 20 * MIN });
      await insertSession(db, ana.id, subAna, { startedAgo: 10 });
      expect(first).toBeTruthy();
      const n = await db.query("select count(*)::int as n from public.study_sessions where user_id = $1", [ana.id]);
      expect(n.rows[0].n).toBe(3);
    }));

  it("duas pessoas podem ter uma sessão aberta cada", () =>
    withRollback(async (db) => {
      const { ana, bia, subAna, subBia } = await setup(db);
      await insertSession(db, ana.id, subAna);
      await insertSession(db, bia.id, subBia);
      const open = await db.query("select count(*)::int as n from public.study_sessions where ended_at is null");
      expect(open.rows[0].n).toBe(2);
    }));
});

describe.skipIf(!databaseUrl)("UC04: integridade dos tempos (#33)", () => {
  it("aceita as formas válidas: rodando, pausada, rodando após pausa e encerrada", () =>
    withRollback(async (db) => {
      const { ana, bia, subAna, subBia } = await setup(db);
      // encerrada com pausa no meio: iniciou há 120 min, rodou 20, pausou 20, retomou há 80 e parou há 60.
      // Decorrido 60 min, tempo ativo total 40 min (active_ms já é o total quando encerrada).
      await insertSession(db, ana.id, subAna, { startedAgo: 120, resumedAgo: 80, activeMs: 40 * MIN, endedAgo: 60 });
      // rodando, sem pausas
      await insertSession(db, ana.id, subAna, { startedAgo: 30 });
      // pausada no primeiro intervalo
      await insertSession(db, bia.id, subBia, { startedAgo: 30, pausedAgo: 10 });
    }));

  it("aceita sessão aberta com tempo ativo fechado e nova retomada (pausa no meio)", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      // iniciou há 60 min, rodou 20 min, pausou por 10 min, retomou há 30 min: ainda aberta
      const id = await insertSession(db, ana.id, subAna, { startedAgo: 60, resumedAgo: 30, activeMs: 20 * MIN });
      expect(id).toBeTruthy();
    }));

  it.each([
    ["source diferente de timer (pomodoro)", { source: "pomodoro" }],
    ["source diferente de timer (manual)", { source: "manual" }],
    ["active_ms negativo", { activeMs: -1 }],
    ["last_resumed_at antes de started_at", { startedAgo: 10, resumedAgo: 20 }],
    ["paused_at antes de last_resumed_at", { startedAgo: 60, resumedAgo: 20, pausedAgo: 30 }],
    ["ended_at antes de last_resumed_at", { startedAgo: 60, resumedAgo: 20, activeMs: 10 * MIN, endedAgo: 30 }],
    ["ended_at antes de started_at", { startedAgo: 10, endedAgo: 20 }],
    ["encerrada e pausada ao mesmo tempo", { startedAgo: 60, pausedAgo: 30, endedAgo: 10, activeMs: 30 * MIN }],
    ["active_ms maior que o decorrido até last_resumed_at (aberta)", { startedAgo: 60, resumedAgo: 30, activeMs: 30 * MIN + 1 }],
    ["active_ms maior que o decorrido até o fim (encerrada)", { startedAgo: 60, endedAgo: 10, activeMs: 50 * MIN + 1 }],
  ] satisfies [string, Shape][])("recusa: %s", (_name, shape) =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const error = await insertSession(db, ana.id, subAna, shape).then(
        () => null,
        (e: { code?: string }) => e,
      );
      expect(error?.code).toMatch(/^23514$/);
    }));

  it("o limite exato de active_ms é aceito (encerrada sem pausas)", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      expect(await insertSession(db, ana.id, subAna, { startedAgo: 60, endedAgo: 10, activeMs: 50 * MIN })).toBeTruthy();
    }));

  it("a matéria tem de ser do mesmo dono, existir e não ser nula", () =>
    withRollback(async (db) => {
      const { ana, bia, subAna, subBia } = await setup(db);
      const sql = "insert into public.study_sessions (user_id, subject_id) values ($1, $2)";
      expect(await code(db, sql, [ana.id, subBia])).toBe("23503");
      expect(await code(db, sql, [bia.id, subAna])).toBe("23503");
      expect(await code(db, sql, [ana.id, "00000000-0000-0000-0000-000000000000"])).toBe("23503");
      expect(await code(db, sql, [ana.id, null])).toBe("23502");
    }));

  it("is_hidden é not null e começa falso", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const id = await insertSession(db, ana.id, subAna);
      const r = await db.query("select is_hidden from public.study_sessions where id = $1", [id]);
      expect(r.rows[0].is_hidden).toBe(false);
      expect(await code(db, "update public.study_sessions set is_hidden = null where id = $1", [id])).toBe("23502");
      const col = await db.query(
        "select is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name = 'study_sessions' and column_name = 'is_hidden'",
      );
      expect(col.rows[0]).toEqual({ is_nullable: "NO", column_default: "false" });
    }));

  it("matéria com sessões não pode ser apagada, nem pelo administrador (histórico)", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      await insertSession(db, ana.id, subAna);
      expect(await code(db, "delete from public.subjects where id = $1", [subAna])).toBe("23503");
    }));

  it("apagar o usuário apaga as sessões dele", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const id = await insertSession(db, ana.id, subAna);
      await db.query("delete from auth.users where id = $1", [ana.id]);
      expect((await db.query("select 1 from public.study_sessions where id = $1", [id])).rowCount).toBe(0);
    }));

  it("atualiza updated_at sozinho", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const id = await insertSession(db, ana.id, subAna);
      // O gatilho sobrescreve updated_at em todo UPDATE; para retroceder a data, desliga-se o gatilho e religa-se em seguida.
      await db.query("alter table public.study_sessions disable trigger study_sessions_set_updated_at");
      await db.query("update public.study_sessions set updated_at = now() - interval '1 day' where id = $1", [id]);
      await db.query("alter table public.study_sessions enable trigger study_sessions_set_updated_at");
      const before = await db.query("select updated_at < now() - interval '1 hour' as old from public.study_sessions where id = $1", [id]);
      expect(before.rows[0].old).toBe(true);

      await asUser(db, ana.id, async () => {
        await db.query("update public.study_sessions set is_hidden = true where id = $1", [id]);
      });
      const r = await db.query("select updated_at > now() - interval '1 minute' as fresh from public.study_sessions where id = $1", [id]);
      expect(r.rows[0].fresh).toBe(true);
    }));
});

describe.skipIf(!databaseUrl)("UC04: acesso mínimo e isolamento (#33)", () => {
  it("o dono lê as próprias sessões, abertas e encerradas", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const closed = await insertSession(db, ana.id, subAna, { startedAgo: 90, endedAgo: 60, activeMs: 30 * MIN });
      const open = await insertSession(db, ana.id, subAna, { startedAgo: 10 });
      await asUser(db, ana.id, async () => {
        expect(await visible(db, closed)).toBe(1);
        expect(await visible(db, open)).toBe(1);
      });
    }));

  it("o dono altera só is_hidden; user_id, tempos, matéria, origem e id são recusados", () =>
    withRollback(async (db) => {
      const { ana, bia, subAna } = await setup(db);
      const id = await insertSession(db, ana.id, subAna, { startedAgo: 30 });
      await asUser(db, ana.id, async () => {
        const hide = await db.query("update public.study_sessions set is_hidden = true where id = $1", [id]);
        expect(hide.rowCount).toBe(1);

        const attempts: [string, unknown[]][] = [
          ["ended_at = now()", []],
          ["started_at = now() - interval '5 hours'", []],
          ["last_resumed_at = now()", []],
          ["active_ms = 999999999", []],
          ["paused_at = now()", []],
          ["edited_at = now()", []],
          ["source = 'timer'", []],
          ["subject_id = gen_random_uuid()", []],
          ["user_id = $2", [bia.id]],
          ["id = gen_random_uuid()", []],
          ["created_at = now()", []],
          ["updated_at = now()", []],
          ["archived_at = now()", []],
        ];
        for (const [set, extra] of attempts) {
          expect(await code(db, `update public.study_sessions set ${set} where id = $1`, [id, ...extra])).toBe("42501");
        }
      });
      const row = await db.query("select ended_at, paused_at, active_ms from public.study_sessions where id = $1", [id]);
      expect(row.rows[0]).toEqual({ ended_at: null, paused_at: null, active_ms: "0" });
    }));

  it("o app não insere nem apaga sessão: o início é por função (#35) e nada é apagado", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const id = await insertSession(db, ana.id, subAna, { startedAgo: 90, endedAgo: 60, activeMs: 30 * MIN });
      await asUser(db, ana.id, async () => {
        expect(await code(db, "insert into public.study_sessions (subject_id) values ($1)", [subAna])).toBe("42501");
        expect(await code(db, "insert into public.study_sessions (subject_id, started_at) values ($1, now() - interval '9 hours')", [subAna])).toBe("42501");
        expect(await code(db, "delete from public.study_sessions where id = $1", [id])).toBe("42501");
      });
      expect(await db.query("select 1 from public.study_sessions where id = $1", [id]).then((r) => r.rowCount)).toBe(1);
    }));

  it("o outro do grupo não altera nem apaga, mesmo podendo ler as horas", () =>
    withRollback(async (db) => {
      const { ana, bia, subAna } = await setup(db);
      const closed = await insertSession(db, ana.id, subAna, { startedAgo: 90, endedAgo: 60, activeMs: 30 * MIN });
      const open = await insertSession(db, ana.id, subAna, { startedAgo: 10 });
      await asUser(db, bia.id, async () => {
        expect((await db.query("update public.study_sessions set is_hidden = true where id = any($1)", [[closed, open]])).rowCount).toBe(0);
        expect(await code(db, "update public.study_sessions set ended_at = now() where id = $1", [open])).toBe("42501");
        expect(await code(db, "delete from public.study_sessions where id = $1", [open])).toBe("42501");
      });
      const r = await db.query("select count(*)::int as n from public.study_sessions where is_hidden", []);
      expect(r.rows[0].n).toBe(0);
    }));

  it("e-mail bloqueado não lê nem altera; volta ao desbloquear", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const id = await insertSession(db, ana.id, subAna);
      await block(db, ana);
      await asUser(db, ana.id, async () => {
        expect(await visible(db, id)).toBe(0);
        expect((await db.query("update public.study_sessions set is_hidden = true where id = $1", [id])).rowCount).toBe(0);
      });
      await unblock(db, ana);
      await asUser(db, ana.id, async () => {
        expect(await visible(db, id)).toBe(1);
      });
    }));

  it("visitante (anon) não lê nem escreve", () =>
    withRollback(async (db) => {
      const { ana, subAna } = await setup(db);
      const id = await insertSession(db, ana.id, subAna);
      await asAnon(db, async () => {
        expect(await code(db, "select * from public.study_sessions")).toBe("42501");
        expect(await code(db, "update public.study_sessions set is_hidden = true where id = $1", [id])).toBe("42501");
        expect(await code(db, "insert into public.study_sessions (subject_id) values ($1)", [subAna])).toBe("42501");
      });
    }));

  it("a tabela não está na publicação do Realtime", () =>
    withRollback(async (db) => {
      const r = await db.query("select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'study_sessions'");
      expect(r.rowCount).toBe(0);
    }));
});

describe.skipIf(!databaseUrl)("UC04: o outro lê as horas respeitando a ocultação (#34)", () => {
  // Duas sessões encerradas da ana: 30 e 20 minutos.
  async function twoClosed(db: Db) {
    const base = await setup(db);
    const first = await insertSession(db, base.ana.id, base.subAna, { startedAgo: 90, endedAgo: 60, activeMs: 30 * MIN });
    const second = await insertSession(db, base.ana.id, base.subAna, { startedAgo: 50, endedAgo: 30, activeMs: 20 * MIN });
    return { ...base, first, second };
  }

  const hideHours = (db: Db, userId: string, value: boolean) =>
    db.query("update public.privacy_settings set hide_hours = $2 where user_id = $1", [userId, value]);

  // Total em ms das sessões de `owner` que a pessoa logada enxerga, como uma tela somaria.
  const totalOf = (db: Db, owner: string) =>
    db
      .query("select coalesce(sum(active_ms), 0)::int as total from public.study_sessions where user_id = $1", [owner])
      .then((r) => r.rows[0].total as number);

  it("o outro do grupo vê as sessões encerradas", () =>
    withRollback(async (db) => {
      const { ana, bia, first, second } = await twoClosed(db);
      await asUser(db, bia.id, async () => {
        expect(await visible(db, first)).toBe(1);
        expect(await visible(db, second)).toBe(1);
        expect(await totalOf(db, ana.id)).toBe(50 * MIN);
      });
    }));

  it.each([
    ["rodando", { startedAgo: 10 }],
    ["pausada", { startedAgo: 30, pausedAgo: 10 }],
  ] satisfies [string, Shape][])("sessão aberta (%s) nunca aparece para o outro; o dono vê", (_name, shape) =>
    withRollback(async (db) => {
      const { ana, bia, subAna } = await setup(db);
      const open = await insertSession(db, ana.id, subAna, shape);
      await asUser(db, bia.id, async () => {
        expect(await visible(db, open)).toBe(0);
      });
      await asUser(db, ana.id, async () => {
        expect(await visible(db, open)).toBe(1);
      });
    }));

  it("ocultar as horas esconde tudo do outro na hora, não do dono; ao reexibir, volta", () =>
    withRollback(async (db) => {
      const { ana, bia, first, second } = await twoClosed(db);
      await hideHours(db, ana.id, true);
      await asUser(db, bia.id, async () => {
        expect(await visible(db, first)).toBe(0);
        expect(await visible(db, second)).toBe(0);
        expect(await totalOf(db, ana.id)).toBe(0);
      });
      await asUser(db, ana.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(50 * MIN);
      });
      await hideHours(db, ana.id, false);
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(50 * MIN);
      });
    }));

  it("item oculto pelo dono some para o outro, também da soma; os demais continuam", () =>
    withRollback(async (db) => {
      const { ana, bia, first, second } = await twoClosed(db);
      await asUser(db, ana.id, async () => {
        await db.query("update public.study_sessions set is_hidden = true where id = $1", [first]);
        expect(await visible(db, first)).toBe(1);
      });
      await asUser(db, bia.id, async () => {
        expect(await visible(db, first)).toBe(0);
        expect(await visible(db, second)).toBe(1);
        expect(await totalOf(db, ana.id)).toBe(20 * MIN);
      });
    }));

  it("ocultar outras categorias não esconde as horas", () =>
    withRollback(async (db) => {
      const { ana, bia } = await twoClosed(db);
      await db.query(
        "update public.privacy_settings set hide_status = true, hide_performance = true, hide_mistakes = true, hide_plan_progress = true where user_id = $1",
        [ana.id],
      );
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(50 * MIN);
      });
    }));

  it("quem oculta as próprias horas continua vendo as do outro", () =>
    withRollback(async (db) => {
      const { ana, bia } = await twoClosed(db);
      await hideHours(db, bia.id, true);
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(50 * MIN);
      });
    }));

  it("dono bloqueado some para o outro e volta ao desbloquear", () =>
    withRollback(async (db) => {
      const { ana, bia } = await twoClosed(db);
      await block(db, ana);
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(0);
      });
      await unblock(db, ana);
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(50 * MIN);
      });
    }));

  it("quem está bloqueado não vê as horas do outro", () =>
    withRollback(async (db) => {
      const { ana, bia } = await twoClosed(db);
      await block(db, bia);
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(0);
      });
    }));

  it("o dono lê as próprias sessões, abertas e encerradas, mesmo com tudo oculto", () =>
    withRollback(async (db) => {
      const { ana, subAna, first, second } = await twoClosed(db);
      const open = await insertSession(db, ana.id, subAna, { startedAgo: 10, isHidden: true });
      await db.query("update public.study_sessions set is_hidden = true where user_id = $1", [ana.id]);
      await hideHours(db, ana.id, true);
      await asUser(db, ana.id, async () => {
        for (const id of [first, second, open]) expect(await visible(db, id)).toBe(1);
      });
    }));

  it("quem está em outro grupo não vê", () =>
    withRollback(async (db) => {
      const { ana, bia } = await twoClosed(db);
      const g = await db.query("insert into public.study_groups (name) values ('Outro grupo') returning id");
      await db.query("update public.group_members set left_at = now() where user_id = $1", [bia.id]);
      await db.query("insert into public.group_members (group_id, user_id) values ($1, $2)", [g.rows[0].id, bia.id]);
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(0);
      });
    }));

  it("quem saiu do grupo deixa de ver", () =>
    withRollback(async (db) => {
      const { ana, bia } = await twoClosed(db);
      await db.query("update public.group_members set left_at = now() where user_id = $1", [bia.id]);
      await asUser(db, bia.id, async () => {
        expect(await totalOf(db, ana.id)).toBe(0);
      });
    }));
});
