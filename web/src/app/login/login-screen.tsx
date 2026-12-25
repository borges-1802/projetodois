"use client";

import { useEffect } from "react";
import { BrandSymbol } from "@/components/brand/symbol";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";
import { NO_ANSWER } from "@/lib/forms/guard";
import { warning } from "@/lib/forms/notice";
import { useFormAction } from "@/lib/forms/use-form-action";
import { signInWithGoogle } from "./actions";
import type { LoginError } from "./errors";

const NO_CONNECTION: LoginError = { message: NO_ANSWER, retry: "Tentar de novo" };

export function LoginScreen({ configured, error: urlError }: { configured: boolean; error: LoginError | null }) {
  const { state, pending, form } = useFormAction<LoginError>(async () => {
    await signInWithGoogle();
    return null;
  }, NO_CONNECTION);
  const error = pending ? null : (state ?? urlError);

  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return (
    <main className="flex flex-1 flex-col md:grid md:grid-cols-[1.15fr_1fr]">
      <div className="flex min-h-46 flex-1 flex-col items-center overflow-hidden before:flex-3 before:content-[''] after:flex-2 after:content-[''] md:after:flex-3">
        <BrandSymbol joining={pending} />
      </div>

      <div className="flex shrink-0 flex-col gap-6 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:grid md:grid-rows-[1fr_auto_1fr] md:pl-4 md:pt-6 lg:pr-24">
        <div className="flex flex-col gap-6 md:row-start-2 md:max-w-104">
          <div className="space-y-2">
            <h1 className="font-display text-display-xl">Nossa Sala</h1>
            <p className="text-body-lg text-ink-muted">
              Cada um no seu ritmo.
              <br />
              Sempre juntos.
            </p>
          </div>

          {!configured && (
            <Notice message={warning("Backend não configurado", "Preencha o web/.env.local e reinicie o app.")} />
          )}
          {error && <Notice message={error.message} />}

          <form {...form} className="space-y-3">
            <button
              type="submit"
              disabled={!configured || pending}
              className={cn(
                "flex min-h-13 w-full items-center justify-center gap-3 rounded-md px-5 py-3 text-body-lg font-semibold transition disabled:cursor-not-allowed",
                pending ? "bg-surface-inset text-ink-muted" : "bg-ink text-surface-page hover:bg-white disabled:opacity-50",
              )}
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z" />
                <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
                <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
                <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
              </svg>
              <span role="status">{pending ? "Abrindo o Google…" : (error?.retry ?? "Entrar com Google")}</span>
            </button>
            <p className="text-caption text-ink-muted">Acesso exclusivo para contas autorizadas.</p>
          </form>
        </div>

        <p className="text-caption text-ink-muted md:row-start-3 md:self-end md:pb-4">Em desenvolvimento</p>
      </div>
    </main>
  );
}
