export type Identity = "user-one" | "user-two";

export const NAME_COLOR: Record<Identity, string> = { "user-one": "text-user-one-text", "user-two": "text-user-two-text" };

export type ProfileRow = { user_id: string; display_name: string; created_at: string };

export type Person = { userId: string; name: string; identity: Identity; photo?: string };

// Cada pessoa tem uma cor fixa. Enquanto a identidade não é uma escolha guardada no perfil, ela vem da ordem de
// criação do perfil (o mais antigo é user-one), igual para as duas pessoas. Só duas vagas, como em D13:
// uma terceira pessoa fica de fora até haver associação explícita.
export function assignIdentities(rows: ProfileRow[]): Person[] {
  return [...rows]
    .sort((a, b) => {
      const byDate = Date.parse(a.created_at) - Date.parse(b.created_at);
      return byDate !== 0 ? byDate : a.user_id.localeCompare(b.user_id);
    })
    .slice(0, 2)
    .map((row, index) => ({
      userId: row.user_id,
      name: row.display_name,
      identity: index === 0 ? "user-one" : "user-two",
    }));
}
