"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setPrivacy } from "@/app/privacidade/actions";
import { Switch } from "@/components/ui/switch";
import { PRIVACY_ITEMS, type PrivacyColumn, type PrivacySettings } from "@/lib/privacy/settings";

export function PrivacyForm({ settings }: { settings: PrivacySettings }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // mostra a escolha na hora; se o servidor recusar, volta sozinho para o que está gravado
  const [shown, show] = useOptimistic(settings, (current, change: { column: PrivacyColumn; hidden: boolean }) => ({
    ...current,
    [change.column]: change.hidden,
  }));

  function change(column: PrivacyColumn, hidden: boolean) {
    setError(null);
    startTransition(async () => {
      show({ column, hidden });
      setError(await setPrivacy(column, hidden));
    });
  }

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="rounded-md bg-danger-tint px-4 py-3 text-body text-danger-text">
          {error}
        </p>
      )}
      <ul>
        {PRIVACY_ITEMS.map((item) => (
          <li key={item.column} className="space-y-1 border-b border-line py-3">
            <Switch
              label={item.label}
              checked={shown[item.column]}
              disabled={pending}
              onCheckedChange={(hidden) => change(item.column, hidden)}
            />
            <p className="pr-16 text-caption text-ink-muted">
              {item.effect}
              {!item.ready && " Essa parte ainda não existe no app; a escolha já fica salva."}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
