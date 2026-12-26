// UC05: monta o lado de cada pessoa a partir do que together_status() devolveu.

import type { TogetherSide } from "@/components/juntos/together";
import type { Identity, Person } from "./identity";

// "12:07" = doze minutos e sete segundos; "1:05:09" a partir de uma hora.
function formatCard(ms: number): string {
  const total = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(total % 60)}` : `${two(minutes)}:${two(total % 60)}`;
}

export type StatusRow = { user_id: string; state: string; subject_name: string | null; active_ms: number | string | null };

// elapsedMs: quanto passou desde que a resposta chegou. Só conta para quem está estudando.
export function buildSide(
  identity: Identity,
  meId: string,
  people: Person[],
  rows: StatusRow[],
  elapsedMs: number,
): TogetherSide {
  const person = people.find((p) => p.identity === identity);
  if (!person) return { person: identity, pending: true };

  const base = { person: identity, name: person.name, isMe: person.userId === meId };
  const row = rows.find((r) => r.user_id === person.userId);
  // sem linha ou valor desconhecido: indisponível
  if (!row || (row.state !== "studying" && row.state !== "paused" && row.state !== "offline")) {
    return { ...base, status: "unavailable" };
  }

  const time =
    row.active_ms === null || row.state === "offline"
      ? undefined
      : formatCard(Number(row.active_ms) + (row.state === "studying" ? Math.max(0, elapsedMs) : 0));
  return { ...base, status: row.state, subject: row.subject_name ?? undefined, time };
}
