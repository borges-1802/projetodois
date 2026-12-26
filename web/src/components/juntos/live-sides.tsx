"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NudgeButton } from "./nudge-button";
import { TogetherBook, TogetherCircles, type TogetherSide } from "./together";
import { ViewSwitch } from "@/components/ui/view-switch";
import type { Identity, Person } from "@/lib/juntos/identity";
import { buildSide, type StatusRow } from "@/lib/juntos/status";
import { createClient } from "@/lib/supabase/client";

const TICK_MS = 250;
const REFRESH_MS = 60_000;

export function LiveSides({ meId, people, rows, view }: { meId: string; people: Person[]; rows: StatusRow[]; view: 0 | 1 }) {
  const router = useRouter();
  // quanto tempo passou desde que estas linhas chegaram (relógio monotônico, não o do aparelho)
  const [clock, setClock] = useState({ rows, elapsed: 0 });

  useEffect(() => {
    const receivedAt = performance.now();
    const timer = setInterval(() => {
      // só redesenha quando o segundo muda
      const elapsed = Math.floor((performance.now() - receivedAt) / 1000) * 1000;
      setClock((current) => (current.rows === rows && current.elapsed === elapsed ? current : { rows, elapsed }));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [rows]);

  useEffect(() => {
    const supabase = createClient();
    let closed = false;
    const channel = supabase
      .channel("status-signals", { config: { private: true } })
      // o sinal não traz o status: só manda consultar o servidor de novo
      .on("postgres_changes", { event: "*", schema: "public", table: "status_signals" }, () => router.refresh());
    void supabase.realtime.setAuth().then(() => {
      // entrou depois de perder sinais: consulta de novo ao conectar
      if (!closed) channel.subscribe((state) => state === "SUBSCRIBED" && router.refresh());
    });

    // celular que dormiu perde o canal; ao voltar para a tela, consulta de novo
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [router]);

  // O fim de um bloco do pomodoro não gera sinal: enquanto alguém aparece estudando, consulta de novo a cada minuto.
  const studying = rows.some((row) => row.state === "studying");
  useEffect(() => {
    if (!studying) return;
    const timer = setInterval(() => document.visibilityState === "visible" && router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [studying, router]);

  const elapsed = clock.rows === rows ? clock.elapsed : 0;
  // o botão de toque só entra no cartão da outra pessoa, qualquer que seja o status dela
  const side = (identity: Identity): TogetherSide => {
    const built = buildSide(identity, meId, people, rows, elapsed);
    const person = people.find((p) => p.identity === identity);
    if (!person || "pending" in built) return built;
    const withPhoto = { ...built, photo: person.photo };
    return person.userId === meId ? withPhoto : { ...withPhoto, action: <NudgeButton to={person.userId} /> };
  };

  const sides = { left: side("user-one"), right: side("user-two") };
  return (
    <ViewSwitch view="ver-juntos" label="Ver Juntos como" names={["Círculos", "Livro"]} initial={view}>
      <TogetherCircles {...sides} />
      <TogetherBook {...sides} />
    </ViewSwitch>
  );
}
