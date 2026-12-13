import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<div className="h-10 animate-pulse rounded-lg bg-foreground/5" />}>
        <Greeting />
      </Suspense>
      <p className="text-foreground/60">Em desenvolvimento...</p>
    </main>
  );
}

async function Greeting() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (!profile) redirect("/login?error=not_allowed");

  return (
    <header className="flex items-center justify-between">
      <h1 className="text-xl font-semibold">Olá, {profile.display_name}</h1>
      <form action="/auth/signout" method="post">
        <button type="submit" className="rounded-lg px-3 py-2 text-sm text-foreground/70 hover:bg-foreground/5">
          Sair
        </button>
      </form>
    </header>
  );
}
