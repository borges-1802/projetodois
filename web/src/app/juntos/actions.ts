"use server";

import { after } from "next/server";
import { z } from "zod";
import { deliverNudge } from "@/lib/nudges/deliver";
import { requireSession } from "@/lib/subjects/load";

export type NudgeResult = { ok: boolean; text: string };

const FAILED = "Não foi possível enviar o toque.";
const REFUSED: Record<string, string> = {
  too_soon: "Espere um minuto para tocar de novo.",
  daily_limit: "Você chegou ao limite de 20 toques hoje.",
};

export async function sendNudge(to: unknown): Promise<NudgeResult> {
  const parsed = z.uuid().safeParse(to);
  if (!parsed.success) return { ok: false, text: FAILED };

  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase.rpc("send_nudge", { p_to: parsed.data });
  if (error || data !== "ok") return { ok: false, text: REFUSED[data as string] ?? FAILED };

  const profile = await supabase.from("profiles").select("display_name").eq("user_id", userId).maybeSingle();
  const name = profile.data?.display_name ?? "Alguém";
  after(() => deliverNudge(parsed.data, name));
  return { ok: true, text: "Toque enviado." };
}
