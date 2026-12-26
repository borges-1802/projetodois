import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { PrivacyForm } from "@/components/privacy/privacy-form";
import { DeviceState } from "@/components/push/device-state";
import { SignOutButton } from "@/components/push/sign-out-button";
import { IosInstallHint } from "@/components/pwa/ios-install-hint";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button-link";
import { Columns, Page } from "@/components/ui/page";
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
                <Setting href="/perfil" name="Perfil e foto" />
                <Setting href="/eu/pomodoro" name="Pomodoro">
                  {minutes.focus} e {minutes.rest} min
                </Setting>
                <Setting href="/notificacoes" name="Notificações deste aparelho">
                  <DeviceState />
                </Setting>
              </ul>
              <SignOutButton />
            </section>
            <IosInstallHint />
          </>
        }
      >
        <section aria-labelledby="visible-title" className="space-y-2">
          <h2 id="visible-title" className="wrap-anywhere font-display text-heading">
            {other ? `O que ${other.name} vê` : "O que a outra pessoa vê"}
          </h2>
          <PrivacyForm settings={privacy} only={["hide_status", "hide_hours", "hide_plan_progress"]} />
          <ButtonLink href="/privacidade" variant="secondary">
            Ver tudo
          </ButtonLink>
        </section>
      </Columns>
    </>
  );
}

function Setting({ href, name, children }: { href: string; name: string; children?: ReactNode }) {
  return (
    <li>
      <Link href={href} className="group flex min-h-12 items-baseline gap-2 py-3">
        <span className="underline-offset-4 group-hover:underline">{name}</span>
        {children && (
          <>
            <span aria-hidden className="min-w-5 flex-1 border-b-2 border-dotted border-line-strong" />
            <span className="shrink-0 text-ink-muted tabular-nums">{children}</span>
          </>
        )}
      </Link>
    </li>
  );
}
