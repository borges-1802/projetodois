"use client";

import { startTransition, useEffect, useRef } from "react";
import { endFocusBlock } from "@/app/hoje/actions";
import { pomodoroAlert } from "@/lib/timer/alert";
import type { PomodoroWatch } from "@/lib/timer/load";

// Aviso do pomodoro em qualquer tela (fica no layout). No fim do foco avisa e pede a pausa ao servidor; no fim da
// pausa só avisa (retomar é da pessoa). Um setTimeout por fim: o navegador atrasa intervalos repetidos em aba
// escondida.
export function PomodoroWatcher({ id, block, serverNow, paused, phase, remainingMs }: PomodoroWatch) {
  const alerted = useRef("");
  const asked = useRef("");

  useEffect(() => {
    // pausa manual no meio do foco, ou pausa que já tinha acabado quando os dados chegaram
    if (phase === "focus" ? paused : remainingMs === 0) return;

    // a folga evita pedir a pausa um instante antes do fim do bloco no banco
    const timer = window.setTimeout(() => {
      if (phase === "break") return pomodoroAlert("A pausa terminou. Retome quando quiser.");
      if (alerted.current !== block) {
        alerted.current = block;
        pomodoroAlert("Bloco de foco concluído. Hora da pausa.");
      }
      if (asked.current === block) return;
      asked.current = block;
      startTransition(async () => {
        try {
          await endFocusBlock(id);
        } catch {
          // sem rede: tenta de novo quando a tela for atualizada
          asked.current = "";
        }
      });
    }, remainingMs + 200);
    return () => window.clearTimeout(timer);
  }, [id, block, serverNow, paused, phase, remainingMs]);

  return null;
}
