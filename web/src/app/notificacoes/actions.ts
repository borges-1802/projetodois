"use server";

import { sendPush } from "@/lib/push/send";
import { endpointSchema, subscriptionSchema } from "@/lib/push/schema";
import { requireSession } from "@/lib/subjects/load";

const SAVE_ERROR = "Não foi possível ativar neste aparelho. Tente de novo.";

export async function saveSubscription(input: unknown): Promise<string | null> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return SAVE_ERROR;

  const { supabase } = await requireSession();
  const { endpoint, keys } = parsed.data;
  const { error } = await supabase.from("push_subscriptions").insert({ endpoint, ...keys });
  if (!error) return null;
  // endereço repetido só serve se a linha já for desta conta
  return error.code === "23505" && (await isSubscribed(endpoint)) ? null : SAVE_ERROR;
}

// O navegador guarda a inscrição mesmo quando o servidor não a tem (outra conta no aparelho, limite de 10).
export async function isSubscribed(endpoint: unknown): Promise<boolean> {
  const parsed = endpointSchema.safeParse(endpoint);
  if (!parsed.success) return false;

  const { supabase } = await requireSession();
  const { data } = await supabase.from("push_subscriptions").select("endpoint").eq("endpoint", parsed.data).maybeSingle();
  return Boolean(data);
}

export async function removeSubscription(endpoint: unknown): Promise<string | null> {
  const parsed = endpointSchema.safeParse(endpoint);
  if (!parsed.success) return null; // nada gravado com um endereço assim

  const { supabase } = await requireSession();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data);
  return error ? "Não foi possível desativar. Tente de novo." : null;
}

export async function sendTestNotification(endpoint: unknown): Promise<string | null> {
  const failed = "Não foi possível enviar o teste.";
  const parsed = endpointSchema.safeParse(endpoint);
  if (!parsed.success) return failed;

  const { supabase } = await requireSession();
  // o RLS só devolve a linha se o aparelho for desta pessoa
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("endpoint", parsed.data)
    .maybeSingle();
  if (error) return failed;
  if (!data) return "Este aparelho não está mais inscrito. Desative e ative de novo.";

  const result = await sendPush(data, { title: "Nossa Sala", body: "As notificações estão funcionando.", url: "/notificacoes" });
  if (result === "gone") await supabase.from("push_subscriptions").delete().eq("endpoint", data.endpoint);
  return result === "sent" ? null : failed;
}
