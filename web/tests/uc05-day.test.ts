import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TogetherDay } from "@/components/juntos/together-day";
import { splitDay, type DayRow } from "@/lib/juntos/day";
import type { Person } from "@/lib/juntos/identity";
import { asUser, createAllowedUser, databaseUrl, withRollback, type Db } from "./db";

// UC05: tempo de um dia dos dois, no Juntos.

const people: Person[] = [
  { userId: "a", name: "Ana", identity: "user-one" },
  { userId: "b", name: "Bia", identity: "user-two" },
];
const subjects = [{ id: "s", name: "Álgebra", color: "#7dd3fc" }];
const row = (over: Partial<DayRow> = {}): DayRow => ({ id: "1", user_id: "a", subject_id: "s", started_at: "2027-03-01T11:10:00Z", active_ms: "2700000", ...over });
const split = (rows: DayRow[]) => splitDay("a", people, rows, subjects, (iso) => iso.slice(11, 16));
const html = (rows: DayRow[], day = "2027-03-01") => renderToStaticMarkup(h(TogetherDay, { day, today: "2027-03-02", people: split(rows) }));

describe("UC05: tempo do dia por pessoa", () => {
  it("separa por pessoa e soma o tempo de cada uma", () => {
    const [ana, bia] = split([row(), row({ id: "2", active_ms: 900_000 }), row({ id: "3", user_id: "b", active_ms: 60_000 })]);
    expect([ana.totalMs, ana.entries.length, ana.isMe]).toEqual([3_600_000, 2, true]);
    expect([bia.totalMs, bia.entries.length, bia.isMe]).toEqual([60_000, 1, false]);
  });

  it("sem sessão visível a tela não diz o motivo nem mostra total", () => {
    const out = html([row()]);
    expect(out.match(/Nada para mostrar neste dia\./g)).toHaveLength(1);
    expect(out).not.toContain("0 min");
    for (const word of ["ocult", "escolheu", "não estudou", "privacidade"]) expect(out.toLowerCase()).not.toContain(word);
  });

  it("navega entre dias, sem passar de hoje", () => {
    expect(html([])).toContain('href="/juntos?dia=2027-02-28"');
    expect(html([])).toContain('href="/juntos"');
    expect(html([], "2027-03-02")).toContain("Tempo de hoje");
    expect(html([], "2027-03-02")).not.toContain("Dia seguinte");
  });

  it("nome com marcação é escapado", () => {
    const out = renderToStaticMarkup(
      h(TogetherDay, { day: "2027-03-01", today: "2027-03-01", people: splitDay("a", [{ ...people[0], name: "<img src=x>" }], [], [], String) }),
    );
    expect(out).not.toContain("<img");
  });
});

// A mesma consulta da tela, sem filtro por pessoa: quem protege é o banco.
const DAY = `select user_id from public.study_sessions
  where ended_at is not null and archived_at is null and started_at >= now() - interval '1 day' and started_at < now()`;

async function addSessions(db: Db, userId: string) {
  const sem = await db.query(
    "insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30') returning id",
    [userId],
  );
  const sub = await db.query("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra') returning id", [userId, sem.rows[0].id]);
  // visível, marcada como oculta, arquivada e ainda aberta
  for (const [ago, hidden, archived, open] of [[8, false, false, false], [6, true, false, false], [4, false, true, false], [1, false, false, true]] as const) {
    await db.query(
      `insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, active_ms, ended_at, is_hidden, archived_at)
       values ($1, $2, now() - $3::int * interval '1 hour', now() - $3::int * interval '1 hour', $6,
               case when $5 then null else now() - $3::int * interval '1 hour' + interval '30 minutes' end, $4, case when $7 then now() end)`,
      [userId, sub.rows[0].id, ago, hidden, open, open ? 0 : 1_800_000, archived],
    );
  }
}

describe.skipIf(!databaseUrl)("UC05: quem vê o tempo do dia", () => {
  it("o outro recebe só a sessão visível, e nenhuma com as horas ocultas; quem é bloqueado não recebe nada", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await addSessions(db, ana.id);
      const count = (viewer: string) => asUser(db, viewer, async () => (await db.query(DAY)).rows.filter((r) => r.user_id === ana.id).length);

      expect(await count(ana.id)).toBe(2);
      expect(await count(bia.id)).toBe(1);
      await asUser(db, ana.id, () => db.query("update public.privacy_settings set hide_hours = true where user_id = $1", [ana.id]));
      expect(await count(bia.id)).toBe(0);
      expect(await count(ana.id)).toBe(2);

      await db.query("update public.privacy_settings set hide_hours = false where user_id = $1", [ana.id]);
      await db.query("update private.allowed_emails set blocked_at = now() where lower(email) = (select lower(email) from auth.users where id = $1)", [bia.id]);
      expect(await count(bia.id)).toBe(0);
    }));
});
