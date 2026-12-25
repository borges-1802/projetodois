import "server-only";

import { isMuted } from "./mute";
import { sendPush } from "@/lib/push/send";
import { createAdminClient } from "@/lib/supabase/admin";

export async function deliverNudge(to: string, senderName: string) {
  const admin = createAdminClient();
  if (!admin) {
    console.error("toque sem push: falta SUPABASE_SERVICE_ROLE_KEY");
    return;
  }

  const mute = await admin.from("nudge_mutes").select("muted_until").eq("user_id", to).maybeSingle();
  // sem conseguir conferir o silêncio, não incomoda
  if (mute.error) {
    console.error(`toque sem push: silêncio não lido (${mute.error.code})`);
    return;
  }
  if (isMuted(mute.data?.muted_until)) return;

  const { data, error } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", to);
  if (error) {
    console.error(`toque sem push: aparelhos não lidos (${error.code})`);
    return;
  }

  // só quem chamou: nada de matéria, tempo ou status
  const message = { title: "Nossa Sala", body: `${senderName} te deu um toque.`, url: "/juntos" };
  await Promise.all(
    (data ?? []).map(async (device) => {
      if ((await sendPush(device, message)) === "gone") {
        await admin.from("push_subscriptions").delete().eq("endpoint", device.endpoint);
      }
    }),
  );
}
