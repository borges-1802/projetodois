"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setPrivacy } from "@/app/privacidade/actions";
import { Notice } from "@/components/ui/notice";
import { Switch } from "@/components/ui/switch";
import { guard } from "@/lib/forms/guard";
import type { NoticeMessage } from "@/lib/forms/notice";
import { PRIVACY_ITEMS, PRIVACY_NO_ANSWER, type PrivacyColumn, type PrivacySettings } from "@/lib/privacy/settings";

// "only" mostra algumas escolhas, na ordem pedida; sem ele, todas.
export function PrivacyForm({ settings, only }: { settings: PrivacySettings; only?: PrivacyColumn[] }) {
  const items = only ? only.flatMap((column) => PRIVACY_ITEMS.filter((item) => item.column === column)) : PRIVACY_ITEMS;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<NoticeMessage | null>(null);
  // mostra a escolha na hora; se o servidor recusar, volta sozinho para o que está gravado
  const [shown, show] = useOptimistic(settings, (current, change: { column: PrivacyColumn; hidden: boolean }) => ({
    ...current,
    [change.column]: change.hidden,
  }));

  function change(column: PrivacyColumn, hidden: boolean) {
    setError(null);
    startTransition(async () => {
      show({ column, hidden });
      setError(await guard(() => setPrivacy(column, hidden), PRIVACY_NO_ANSWER));
    });
  }

  return (
    <div className="space-y-4">
      {error && <Notice message={error} />}
      <ul>
        {items.map((item) => (
          <li key={item.column} className="border-b border-line py-2">
            <Switch
              label={item.label}
              description={item.ready ? item.effect : `${item.effect} Ainda não existe no app, mas a escolha já fica salva.`}
              checked={!shown[item.column]}
              words={{ on: "Visível", off: "Oculto" }}
              disabled={pending}
              onCheckedChange={(visible) => change(item.column, !visible)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
