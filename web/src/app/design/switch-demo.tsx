"use client";

import { useState } from "react";
import { Switch } from "@/components/ui/switch";

export function SwitchDemo() {
  const [hours, setHours] = useState(true);
  const [status, setStatus] = useState(false);
  return (
    <div className="space-y-1">
      <Switch label="Mostrar minhas horas" checked={hours} onCheckedChange={setHours} />
      <Switch label="Mostrar meu status" checked={status} onCheckedChange={setStatus} />
      <Switch label="Desativado" checked={false} onCheckedChange={() => {}} disabled />
    </div>
  );
}
