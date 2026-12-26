"use client";

import { useState } from "react";
import { Switch } from "@/components/ui/switch";

const WORDS = { on: "Visível", off: "Oculto" };

export function SwitchDemo() {
  const [hours, setHours] = useState(true);
  const [status, setStatus] = useState(false);
  return (
    <div className="space-y-1">
      <Switch label="Horas" description="Suas sessões e o tempo delas." words={WORDS} checked={hours} onCheckedChange={setHours} />
      <Switch label="Status" words={WORDS} checked={status} onCheckedChange={setStatus} />
      <Switch label="Desativado" words={WORDS} checked={false} onCheckedChange={() => {}} disabled />
    </div>
  );
}
