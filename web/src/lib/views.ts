export type ViewKey = "ver-materias" | "ver-juntos";

// Valor do cookie da troca de visual. Qualquer outra coisa cai no primeiro desenho.
export function readView(value: string | undefined): 0 | 1 {
  return value === "1" ? 1 : 0;
}

const YEAR = 60 * 60 * 24 * 365;

export function saveView(key: ViewKey, value: 0 | 1) {
  document.cookie = `${key}=${value}; path=/; max-age=${YEAR}; samesite=lax`;
}
