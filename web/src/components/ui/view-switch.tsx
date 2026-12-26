"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { saveView, type ViewKey } from "@/lib/views";

// O mesmo conteúdo em dois desenhos. A escolha fica em um cookie deste aparelho, para o servidor já desenhar certo.
export function ViewSwitch({
  view,
  label,
  names,
  initial,
  children,
}: {
  view: ViewKey;
  label: string;
  names: readonly [string, string];
  initial: 0 | 1;
  children: [ReactNode, ReactNode];
}) {
  const [current, setCurrent] = useState(initial);

  function choose(next: 0 | 1) {
    setCurrent(next);
    saveView(view, next);
  }

  return (
    <div className="space-y-2">
      <div role="group" aria-label={label} className="flex gap-5">
        {names.map((name, index) => {
          const active = current === index;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() => choose(index as 0 | 1)}
              className={cn("min-h-11 min-w-11 text-left text-label", active ? "text-ink" : "text-ink-muted hover:text-ink")}
            >
              <span className={active ? "marker decoration-primary-text/38" : undefined}>{name}</span>
            </button>
          );
        })}
      </div>
      {children[current]}
    </div>
  );
}
