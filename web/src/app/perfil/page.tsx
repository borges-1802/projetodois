import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PhotoForm, ProfileForm } from "@/components/profile/profile-forms";
import { photoUrls } from "@/lib/profile/photo";
import { requireSession } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Perfil" };

export default function ProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Perfil</h1>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Início
        </Link>
      </header>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-md bg-surface" />}>
        <Profile />
      </Suspense>
      <Link
        href="/notificacoes"
        className="inline-flex min-h-11 items-center self-start rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset"
      >
        Notificações
      </Link>
    </main>
  );
}

async function Profile() {
  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("profiles")
    .select("user_id, display_name, timezone, avatar_path, avatar_url")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) throw new Error("Não foi possível carregar o perfil.");

  const photos = await photoUrls(supabase, [data]);
  const zones = Intl.supportedValuesOf("timeZone");
  if (!zones.includes(data.timezone)) zones.unshift(data.timezone);

  return (
    <div className="space-y-8">
      <PhotoForm name={data.display_name} src={photos.get(userId)} hasOwnPhoto={data.avatar_path !== null} />
      <ProfileForm name={data.display_name} timezone={data.timezone} zones={zones} />
    </div>
  );
}
