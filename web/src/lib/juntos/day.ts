// UC05: tempo de um dia, separado por pessoa. O banco já decidiu quais sessões cada um pode ver.

import type { Identity, Person } from "./identity";

export type DayRow = { id: string; user_id: string; subject_id: string; started_at: string; active_ms: number | string };
export type DaySubject = { id: string; name: string; color: string };
export type DayEntry = { id: string; from: string; subjectName: string; subjectColor: string; activeMs: number };
export type PersonDay = { userId: string; name: string; identity: Identity; isMe: boolean; totalMs: number; entries: DayEntry[] };

export function splitDay(
  meId: string,
  people: Person[],
  rows: DayRow[],
  subjects: DaySubject[],
  clockOf: (iso: string) => string,
): PersonDay[] {
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  return people.map((person) => {
    const entries = rows
      .filter((row) => row.user_id === person.userId)
      .map((row) => ({
        id: row.id,
        from: clockOf(row.started_at),
        subjectName: byId.get(row.subject_id)?.name ?? "Matéria",
        subjectColor: byId.get(row.subject_id)?.color ?? "",
        activeMs: Number(row.active_ms),
      }));
    return {
      userId: person.userId,
      name: person.name,
      identity: person.identity,
      isMe: person.userId === meId,
      totalMs: entries.reduce((sum, entry) => sum + entry.activeMs, 0),
      entries,
    };
  });
}
