import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PrivacyForm } from "@/components/privacy/privacy-form";
import { DeviceState } from "@/components/push/device-state";
import { SignOutButton } from "@/components/push/sign-out-button";
import { IosInstallHint } from "@/components/pwa/ios-install-hint";
import { Avatar } from "@/components/ui/avatar";
import { Columns, Page } from "@/components/ui/page";
import { SettingLink } from "@/components/ui/setting-row";
import { Waiting } from "@/components/ui/waiting";
import { assignIdentities } from "@/lib/juntos/identity";
import { loadPrivacy } from "@/lib/privacy/load";
import { photoUrls } from "@/lib/profile/photo";
import { requireSession } from "@/lib/subjects/load";
import { loadPomodoroMinutes } from "@/lib/timer/load";

export const metadata: Metadata = { title: "Eu" };

export default function MePage() {
  return (
    <Page wide>
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Me />
      </Suspense>
    </Page>
  );
}

async function Me() {
  const { supabase, userId } = await requireSession();
  const [people, privacy, minutes] = await Promise.all([
    supabase.from("profiles").select("user_id, display_name, created_at, avatar_path, avatar_url"),
    loadPrivacy(),
    loadPomodoroMinutes(),
  ]);
  if (people.error) throw new Error("Não foi possível carregar o perfil.");

  const identities = assignIdentities(people.data);
  const me = identities.find((person) => person.userId === userId);
  if (!me) redirect("/login?error=not_allowed");
  const other = identities.find((person) => person.userId !== userId);
  const photos = await photoUrls(supabase, people.data.filter((person) => person.user_id === userId));

  return (
    <>
      <header className="flex items-center gap-4">
        <Avatar name={me.name} person={me.identity} size="lg" src={photos.get(userId)} />
        <h1 className="min-w-0 wrap-anywhere font-display text-title">{me.name}</h1>
      </header>
      <Columns
        aside={
          <>
            <section aria-labelledby="settings-title" className="space-y-2">
              <h2 id="settings-title" className="font-display text-heading">
                Seus ajustes
              </h2>
              <ul>
                <li>
                  <SettingLink href="/perfil" name="Perfil e foto" />
                </li>
                <li>
                  <SettingLink href="/eu/pomodoro" name="Pomodoro">
                    {minutes.focus} e {minutes.rest} min
                  </SettingLink>
                </li>
                <li>
                  <SettingLink href="/notificacoes" name="Notificações deste aparelho">
                    <DeviceState />
                  </SettingLink>
                </li>
                <li>
                  <SignOutButton />
                </li>
              </ul>
            </section>
            <IosInstallHint />
          </>
        }
      >
        <section aria-labelledby="visible-title">
          <h2 id="visible-title" className="pb-2 wrap-anywhere font-display text-heading">
            {other ? `O que ${other.name} vê` : "O que a outra pessoa vê"}
          </h2>
          <PrivacyForm settings={privacy} only={["hide_status", "hide_hours", "hide_plan_progress"]} />
          <SettingLink href="/privacidade" name="Todas as opções de privacidade" />
        </section>
      </Columns>
    </>
  );
}
