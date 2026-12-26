"use client";

import { useRef, type SubmitEvent } from "react";
import { removeSubscription } from "@/app/notificacoes/actions";
import { Button } from "@/components/ui/button";
import { currentSubscription } from "@/lib/push/client";

export function SignOutButton() {
  const ready = useRef(false);
  const leaving = useRef(false);

  async function leave(event: SubmitEvent<HTMLFormElement>) {
    if (ready.current) return;
    event.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    const form = event.currentTarget;
    const cleanUp = async () => {
      const subscription = await currentSubscription();
      if (!subscription) return;
      await subscription.unsubscribe();
      await removeSubscription(subscription.endpoint);
    };
    // sair nunca fica preso esperando a rede
    await Promise.race([cleanUp().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    ready.current = true;
    form.requestSubmit();
  }

  return (
    <form className="shrink-0 *:justify-end" action="/auth/signout" method="post" onSubmit={leave}>
      <Button type="submit" variant="secondary">
        Sair
      </Button>
    </form>
  );
}
