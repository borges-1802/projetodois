"use client";

import { useEffect, useState } from "react";
import type { OpenSession } from "@/lib/timer/load";
import { useSafeRefresh } from "@/lib/use-safe-refresh";

export type RunningSession = Pick<OpenSession, "serverNow" | "paused" | "elapsedMs" | "pausedForMs" | "pomodoro">;

// Uma âncora por resposta do servidor: o cronômetro e a faixa das abas contam a partir do mesmo instante.
const anchors = new Map<string, number>();

function anchorOf(serverNow: string): number {
  let anchor = anchors.get(serverNow);
  if (anchor === undefined) {
    anchor = performance.now();
    if (anchors.size > 4) anchors.clear();
    anchors.set(serverNow, anchor);
  }
  return anchor;
}

// Conta a partir do que o servidor calculou. Nada é gravado enquanto conta.
export function useElapsed(session: RunningSession): number {
  const refresh = useSafeRefresh();
  const [tick, setTick] = useState({ serverNow: "", extra: 0 });
  const { serverNow, paused } = session;

  useEffect(() => {
    if (paused) return;
    const anchor = anchorOf(serverNow);
    let wall = Date.now();
    let mono = performance.now();
    const update = () => {
      // Se os dois relógios discordam (aparelho dormiu, hora mudou), pergunta de novo ao servidor.
      const drift = Date.now() - wall - (performance.now() - mono);
      wall = Date.now();
      mono = performance.now();
      if (Math.abs(drift) > 2000) refresh();
      setTick({ serverNow, extra: performance.now() - anchor });
    };
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [serverNow, paused, refresh]);

  const extra = !paused && tick.serverNow === serverNow ? tick.extra : 0;
  const total = session.elapsedMs + extra;
  return !paused && session.pomodoro ? Math.min(total, session.pomodoro.targetMs) : total;
}

// Quanto passou desde a resposta do servidor, para a contagem regressiva da pausa (o cronômetro fica parado).
export function useSince(serverNow: string, active: boolean): number {
  const [tick, setTick] = useState({ serverNow: "", since: 0 });
  useEffect(() => {
    if (!active) return;
    const anchor = anchorOf(serverNow);
    const update = () => setTick({ serverNow, since: performance.now() - anchor });
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [serverNow, active]);
  return tick.serverNow === serverNow ? tick.since : 0;
}
