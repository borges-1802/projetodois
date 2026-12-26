"use client";

import { useEffect, useState, useTransition } from "react";
import { isSubscribed, removeSubscription, saveSubscription, sendTestNotification } from "@/app/notificacoes/actions";
import { IosInstallHint } from "@/components/pwa/ios-install-hint";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Waiting } from "@/components/ui/waiting";
import { danger, success, warning, type NoticeMessage } from "@/lib/forms/notice";
import { currentSubscription, pushSupported, subscribeDevice } from "@/lib/push/client";

type State = "loading" | "unsupported" | "denied" | "off" | "on";

export function NotificationsForm({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [message, setMessage] = useState<NoticeMessage | null>(null);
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

  function run(task: () => Promise<NoticeMessage | null>) {
    setMessage(null);
    startTransition(async () => {
      try {
        setMessage(await task());
      } catch {
        setMessage(danger("Algo deu errado neste aparelho", "Tente de novo."));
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
        return error;
      }
      setState("on");
      return success("Notificações ativadas", "Só neste aparelho.");
    });

  const disable = () =>
    run(async () => {
      const subscription = await currentSubscription();
      if (subscription) {
        const error = await removeSubscription(subscription.endpoint);
        if (error) return error;
        await subscription.unsubscribe();
      }
      setState("off");
      return success("Notificações desativadas", "Só neste aparelho.");
    });

  const test = () =>
    run(async () => {
      const subscription = await currentSubscription();
      const error = await sendTestNotification(subscription?.endpoint);
      return error ?? success("Teste enviado", "Ele chega em alguns segundos.");
    });

  return (
    <div className="space-y-4">
      {message && <Notice message={message} />}
      {state === "loading" && <Waiting label="Conferindo este aparelho" shape="none" />}
      {state === "unsupported" && (
        <>
          <p className="text-body text-ink-muted">
            Este navegador não recebe notificações aqui. No iPhone, instale o app e abra por ele.
          </p>
          <IosInstallHint />
        </>
      )}
      {state === "denied" && (
        <Notice role="status" message={warning("Notificações bloqueadas", "Libere nas configurações do navegador.")} />
      )}
      {state === "off" && (
        <Button size="lg" fullWidth disabled={pending} onClick={enable}>
          Ativar neste aparelho
        </Button>
      )}
      {state === "on" && (
        <div className="space-y-1">
          <Button size="lg" fullWidth disabled={pending} onClick={test}>
            Enviar um teste
          </Button>
          <Button variant="secondary" disabled={pending} onClick={disable}>
            Desativar neste aparelho
          </Button>
        </div>
      )}
    </div>
  );
}
