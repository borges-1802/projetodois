"use client";

import { useEffect, useState } from "react";
import { currentSubscription } from "@/lib/push/client";

// Só este aparelho sabe se tem inscrição. Enquanto não responde, a linha fica sem o estado.
export function DeviceState() {
  const [active, setActive] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    currentSubscription()
      .catch(() => null)
      .then((subscription) => alive && setActive(subscription !== null));
    return () => {
      alive = false;
    };
  }, []);
  return active === null ? null : active ? "ativas" : "desligadas";
}
