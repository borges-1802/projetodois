import "server-only";

import { sendNotification, WebPushError } from "web-push";

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushMessage = { title: string; body: string; url: string };

export function vapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  const subject = process.env.VAPID_SUBJECT ?? "";
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

// "gone": o aparelho cancelou a inscrição, e a linha pode ser apagada.
export async function sendPush(target: PushTarget, message: PushMessage): Promise<"sent" | "gone" | "failed"> {
  const vapidDetails = vapidConfig();
  if (!vapidDetails) return "failed";

  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      { vapidDetails, TTL: 60 * 60, timeout: 10_000 },
    );
    return "sent";
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : undefined;
    if (status === 404 || status === 410) return "gone";
    // o endereço do aparelho não vai para o log: só o código, ou o motivo quando nem houve resposta (chave ou
    // VAPID_SUBJECT inválidos, rede)
    const reason = status ? `status ${status}` : error instanceof Error ? error.message : "sem resposta";
    console.error(`push não enviado (${reason})`);
    return "failed";
  }
}
