"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { BrandMark } from "@/components/brand/mark";
import { cn } from "@/lib/cn";
import type { OpenStrip } from "@/lib/timer/load";
import { useSafeRefresh } from "@/lib/use-safe-refresh";
import { NavIcon } from "./icons";
import { SessionStrip } from "./session-strip";
import { tabOf, TABS } from "./tabs";

export const TOAST_SLOT = "aviso-rapido";

// Outra aba ou outro aparelho pode ter mexido na sessão: ao voltar para esta, busca o estado atual.
function useResyncOnReturn() {
  const refresh = useSafeRefresh();
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [refresh]);
}

// Barra embaixo no celular, menu ao lado no computador. É a mesma navegação: fica presa à borda, sem cobrir o fim da
// página, porque ocupa o próprio espaço.
function Bar({ pathname, session }: { pathname: string; session: OpenStrip | null }) {
  useResyncOnReturn();
  const current = tabOf(pathname);
  return (
    <div className="sticky bottom-0 z-10 order-last lg:top-0 lg:order-first lg:h-dvh lg:w-60 lg:shrink-0">
      <div id={TOAST_SLOT} className="lg:fixed lg:bottom-6 lg:left-70 lg:w-128" />
      <div className="border-t border-line bg-surface-page pr-[env(safe-area-inset-right)] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] lg:flex lg:h-full lg:flex-col lg:gap-5 lg:border-t-0 lg:border-r lg:px-6 lg:py-7">
        <div className="hidden lg:block">
          <BrandMark />
        </div>
        {session && pathname !== "/hoje" && (
          <div className="px-4 pt-1 lg:order-last lg:px-0">
            <SessionStrip session={session} />
          </div>
        )}
        <nav aria-label="Principal" className="px-2 pt-2 lg:flex-1 lg:p-0">
          <ul className="grid grid-cols-4 lg:grid-cols-1">
            {TABS.map(({ href, icon, name }) => {
              const here = current === href;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={here ? (pathname === href ? "page" : "true") : undefined}
                    className={cn(
                      "flex min-h-13 flex-col items-center justify-center gap-1 text-caption lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:text-label",
                      here ? "text-primary-text lg:text-ink" : "text-ink-muted hover:text-ink",
                    )}
                  >
                    <NavIcon name={icon} current={here} />
                    {name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}

export function AppNav({ session }: { session: OpenStrip | null }) {
  const pathname = usePathname();
  return pathname === "/login" ? null : <Bar pathname={pathname} session={session} />;
}
