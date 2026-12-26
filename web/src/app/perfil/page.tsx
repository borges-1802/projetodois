import type { Metadata } from "next";
import { Suspense } from "react";
import { PhotoForm, ProfileForm } from "@/components/profile/profile-forms";
import { ButtonLink } from "@/components/ui/button-link";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { photoUrls } from "@/lib/profile/photo";
import { requireSession } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Perfil" };

export default function ProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Perfil" />
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Profile />
      </Suspense>
      <ButtonLink href="/notificacoes" variant="secondary">
        Notificações
      </ButtonLink>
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
