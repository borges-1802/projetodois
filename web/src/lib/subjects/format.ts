// Meta semanal em minutos -> texto: 360 = "6 h", 90 = "1 h 30", 45 = "45 min".
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

// Minutos -> valor do campo de horas ("6", "1,5").
export function minutesToHoursField(minutes: number | null): string {
  if (minutes === null) return "";
  return String(minutes / 60).replace(".", ",");
}

// "2027-02-01" -> "01/02/2027" (sem passar por Date: não há fuso para errar o dia).
export function formatDateBr(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

// Data de hoje (AAAA-MM-DD) no fuso da pessoa. Fuso desconhecido cai em São Paulo.
export function todayIn(timeZone: string, now = new Date()): string {
  for (const zone of [timeZone, "America/Sao_Paulo"]) {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    } catch {
      // fuso inválido: tenta o próximo
    }
  }
  return now.toISOString().slice(0, 10);
}

export type SemesterLike = { id: string; starts_on: string; ends_on: string; archived_at: string | null };

// Semestre atual primeiro (o que contém hoje), depois os mais recentes. Arquivados só se pedidos.
export function orderSemesters<T extends SemesterLike>(semesters: T[], today: string, showArchived: boolean): T[] {
  const rank = (s: T) => (s.starts_on <= today && today <= s.ends_on ? 0 : 1);
  return semesters
    .filter((s) => showArchived || s.archived_at === null)
    .sort((a, b) => rank(a) - rank(b) || b.starts_on.localeCompare(a.starts_on) || a.id.localeCompare(b.id));
}
