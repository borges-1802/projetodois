"use client";

import { useSyncExternalStore } from "react";
import { needsIosInstallHint } from "@/lib/pwa/ios";

const never = () => () => {};

function show() {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return needsIosInstallHint(navigator.userAgent, navigator.maxTouchPoints, standalone);
}

export function IosInstallHint() {
  const visible = useSyncExternalStore(never, show, () => false);
  if (!visible) return null;

  return (
    <section aria-labelledby="install-title" className="space-y-2 border-l-[0.375rem] border-l-line-strong pl-4">
      <h2 id="install-title" className="text-body-strong">
        Instale no seu iPhone
      </h2>
      <ol className="list-decimal space-y-1 pl-5 text-body text-ink-muted">
        <li>Abra este site no Safari.</li>
        <li>Toque em Compartilhar (o quadrado com a seta para cima).</li>
        <li>Toque em “Adicionar à Tela de Início”.</li>
      </ol>
    </section>
  );
}
