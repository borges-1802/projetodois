"use client";

import { useEffect, useState, useTransition } from "react";
import { isSubscribed, removeSubscription, saveSubscription, sendTestNotification } from "@/app/notificacoes/actions";
import { IosInstallHint } from "@/components/pwa/ios-install-hint";
import { Button } from "@/components/ui/button";
import { currentSubscription, pushSupported, subscribeDevice } from "@/lib/push/client";

type State = "loading" | "unsupported" | "denied" | "off" | "on";
type Message = { text: string; error: boolean };

export function NotificationsForm({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    async function read(): Promise<State> {
      if (!pushSupported()) return "unsupported";
      if (Notification.permission === "denied") return "denied";
      const subscription = await currentSubscription();
      return subscription && (await isSubscribed(subscription.endpoint)) ? "on" : "off";
    }
    void read()
      .catch((): State => "off")
      .then(setState);
  }, []);

  function run(task: () => Promise<Message | null>) {
    setMessage(null);
    startTransition(async () => {
      try {
        setMessage(await task());
      } catch {
        setMessage({ text: "Algo deu errado neste aparelho. Tente de novo.", error: true });
      }
    });
  }

  const enable = () =>
    run(async () => {
      // o pedido de permissão só aparece a partir de um toque da pessoa
      if ((await Notification.requestPermission()) !== "granted") {
        setState(Notification.permission === "denied" ? "denied" : "off");
        return null;
      }
      const subscription = await subscribeDevice(publicKey);
      const error = await saveSubscription(subscription.toJSON());
      if (error) {
        await subscription.unsubscribe();
        return { text: error, error: true };
      }
      setState("on");
      return { text: "Notificações ativadas neste aparelho.", error: false };
    });

  const disable = () =>
    run(async () => {
      const subscription = await currentSubscription();
      if (subscription) {
        const error = await removeSubscription(subscription.endpoint);
        if (error) return { text: error, error: true };
        await subscription.unsubscribe();
      }
      setState("off");
      return { text: "Notificações desativadas neste aparelho.", error: false };
    });

  const test = () =>
    run(async () => {
      const subscription = await currentSubscription();
      const error = await sendTestNotification(subscription?.endpoint);
      return error ? { text: error, error: true } : { text: "Teste enviado. Ele chega em alguns segundos.", error: false };
    });

  return (
    <div className="space-y-4">
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={message.error ? "rounded-md bg-danger-tint px-4 py-3 text-body text-danger-text" : "text-body text-ink"}
        >
          {message.text}
        </p>
      )}
      {state === "loading" && <div className="h-12 animate-pulse rounded-md bg-surface" />}
      {state === "unsupported" && (
        <>
          <p className="text-body text-ink-muted">
            Este navegador não recebe notificações aqui. No iPhone, instale o app e abra por ele.
          </p>
          <IosInstallHint />
        </>
      )}
      {state === "denied" && (
        <p className="text-body text-ink-muted">
          As notificações estão bloqueadas para este site. Libere nas configurações do navegador e volte aqui.
        </p>
      )}
      {state === "off" && (
        <Button size="lg" fullWidth disabled={pending} onClick={enable}>
          Ativar neste aparelho
        </Button>
      )}
      {state === "on" && (
        <div className="space-y-3">
          <Button size="lg" fullWidth disabled={pending} onClick={test}>
            Enviar um teste
          </Button>
          <Button variant="secondary" fullWidth disabled={pending} onClick={disable}>
            Desativar neste aparelho
          </Button>
        </div>
      )}
    </div>
  );
}
