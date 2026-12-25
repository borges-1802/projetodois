import "server-only";

import type { createClient } from "@/lib/supabase/server";

export const AVATAR_BUCKET = "avatars";
const LINK_SECONDS = 60 * 60;

type Client = Awaited<ReturnType<typeof createClient>>;
export type PhotoRow = { user_id: string; avatar_path: string | null; avatar_url: string | null };

// Endereço da foto de cada pessoa: link temporário da foto própria (o RLS do Storage decide quem recebe), ou a
// foto do Google. Se o link falhar, a tela mostra a inicial.
export async function photoUrls(supabase: Client, rows: PhotoRow[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  for (const row of rows) if (!row.avatar_path && row.avatar_url) urls.set(row.user_id, row.avatar_url);

  const own = rows.filter((row) => row.avatar_path);
  if (own.length === 0) return urls;

  const { data } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrls(
    own.map((row) => row.avatar_path as string),
    LINK_SECONDS,
  );
  for (const row of own) {
    const link = data?.find((item) => item.path === row.avatar_path)?.signedUrl;
    if (link) urls.set(row.user_id, link);
  }
  return urls;
}
