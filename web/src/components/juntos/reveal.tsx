"use client";

import { useId, useState, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";

// Botão que abre e fecha o que vem embaixo, com outra ação ao lado dele.
export function Reveal({ show, hide, beside, children }: { show: string; hide: string; beside?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <>
      <div className="flex flex-wrap gap-x-6">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)} className={buttonClasses("secondary")}>
          {open ? hide : show}
        </button>
        {beside}
      </div>
      <div id={bodyId} hidden={!open}>
        {children}
      </div>
    </>
  );
}
