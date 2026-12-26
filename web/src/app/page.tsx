import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand/mark";
import { NavIcon, type NavIconName } from "@/components/nav/icons";
import { IosInstallHint } from "@/components/pwa/ios-install-hint";
import { SignOutButton } from "@/components/push/sign-out-button";
import { ButtonLink } from "@/components/ui/button-link";
import { Waiting } from "@/components/ui/waiting";
import { createClient } from "@/lib/supabase/server";

const PLACES: { href: string; icon: NavIconName; name: string }[] = [
  { href: "/hoje", icon: "today", name: "Hoje" },
  { href: "/materias", icon: "subjects", name: "Matérias" },
  { href: "/juntos", icon: "together", name: "Juntos" },
];

const SETTINGS = [
  { href: "/perfil", name: "Perfil" },
  { href: "/privacidade", name: "Privacidade" },
  { href: "/notificacoes", name: "Notificações" },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-10 px-4 py-10">
      <BrandMark />
      <Suspense fallback={<Waiting label="Carregando" rows={0} />}>
        <Greeting />
      </Suspense>
      <nav aria-label="Principal">
        <ul>
          {PLACES.map(({ href, icon, name }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-14 items-center gap-4 font-display text-title underline-offset-4 hover:underline">
                <NavIcon name={icon} />
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <nav aria-labelledby="settings-title" className="space-y-1">
        <h2 id="settings-title" className="font-display text-heading">
          Seus ajustes
        </h2>
        <ul className="flex flex-wrap gap-x-6">
          {SETTINGS.map(({ href, name }) => (
            <li key={href}>
              <ButtonLink href={href} variant="secondary">
                {name}
              </ButtonLink>
            </li>
          ))}
        </ul>
      </nav>
      <IosInstallHint />
      <p className="text-caption text-ink-muted">Em desenvolvimento</p>
    </main>
  );
}

async function Greeting() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (error) throw new Error("Não foi possível carregar o perfil.");
  if (!profile) redirect("/login?error=not_allowed");

  return (
    <header className="flex items-start justify-between gap-4">
      <h1 className="min-w-0 wrap-anywhere pt-2 font-display text-title">Olá, {profile.display_name}</h1>
      <SignOutButton />
    </header>
  );
}
