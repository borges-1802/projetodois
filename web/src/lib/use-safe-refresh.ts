"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { hasUnsaved } from "@/lib/unsaved";

// Busca o estado atual no servidor. Se a leitura falhar, o Next recarrega a página inteira, e sem rede isso vira a tela
// de erro do navegador. Por isso só atualiza depois de ver que o servidor responde, e nunca com texto por salvar.
export function useSafeRefresh() {
  const router = useRouter();
  const asking = useRef(false);
  return useCallback(async () => {
    if (asking.current || !navigator.onLine || hasUnsaved()) return;
    asking.current = true;
    try {
      const answer = await fetch("/manifest.webmanifest", { method: "HEAD", cache: "no-store" });
      if (answer.ok && !hasUnsaved()) router.refresh();
    } catch {
      // sem servidor: a tela continua como está
    } finally {
      asking.current = false;
    }
  }, [router]);
}
