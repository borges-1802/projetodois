import type { Metadata } from "next";
import { Suspense } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { signInWithGoogle } from "./actions";
import { CleanUrl } from "./clean-url";
import { loginErrorMessage } from "./errors";

async function LoginError({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const message = loginErrorMessage((await searchParams).error);
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md bg-danger-tint px-4 py-3 text-body text-danger-text">
      {message}
    </p>
  );
}

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  const configured = isSupabaseConfigured();
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-12">
      <CleanUrl />
      <div className="w-full max-w-sm space-y-8 text-center">
        <div className="space-y-2">
          <h1 className="font-display text-title-lg">Plataforma de Estudos</h1>
          <p className="text-body text-ink-muted">Entre com sua conta Google.</p>
        </div>

        {!configured && (
          <div role="alert" className="space-y-1 rounded-md bg-warning-tint px-4 py-3 text-left text-body text-warning-text">
            <p className="font-medium">Backend ainda não configurado.</p>
            <p>
              Crie <code>web/.env.local</code> a partir do <code>.env.example</code> com a URL e a chave
              publicável do projeto e reinicie o <code>npm run dev</code>.
            </p>
          </div>
        )}

        <Suspense>
          <LoginError searchParams={searchParams} />
        </Suspense>

        <form action={signInWithGoogle}>
          <button
            type="submit"
            disabled={!configured}
            className="flex min-h-11 w-full items-center justify-center gap-3 rounded-md border border-line-strong bg-surface px-4 py-3 text-body-strong transition hover:bg-surface-inset disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5">
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z" />
              <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
              <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
              <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
            </svg>
            Entrar com Google
          </button>
        </form>
      </div>
    </main>
  );
}
