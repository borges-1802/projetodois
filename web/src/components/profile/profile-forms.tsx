"use client";

import { useState, useTransition, type ChangeEvent } from "react";
import { removePhoto, saveProfile, uploadPhoto, type ProfileState } from "@/app/perfil/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { guard, NO_ANSWER, NO_ANSWER_KEPT } from "@/lib/forms/guard";
import { useFormAction } from "@/lib/forms/use-form-action";
import { PHOTO_ERROR } from "@/lib/profile/schema";

const SIDE = 1024;
const PHOTO_FAILURE: ProfileState = { message: NO_ANSWER };
const PROFILE_FAILURE: NonNullable<ProfileState> = { message: NO_ANSWER_KEPT };

function Message({ state }: { state: ProfileState }) {
  if (!state) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-body text-ink-muted" : "text-body text-danger-text"}>
      {state.message}
    </p>
  );
}

// Reduz no próprio aparelho antes de enviar (o canvas já descarta EXIF e localização; o servidor grava de novo).
async function shrink(file: File): Promise<Blob | null> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

export function PhotoForm({ name, src, hasOwnPhoto }: { name: string; src?: string; hasOwnPhoto: boolean }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ProfileState>(null);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    startTransition(async () => {
      const blob = await shrink(file).catch(() => null);
      input.value = "";
      if (!blob) return setState({ message: PHOTO_ERROR });
      const data = new FormData();
      data.set("photo", blob, "foto.jpg");
      setState(await guard(() => uploadPhoto(data), PHOTO_FAILURE));
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <Avatar name={name} src={src} size="lg" />
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-line-strong bg-surface px-4 text-label hover:bg-surface-inset has-disabled:opacity-50">
          {pending ? "Enviando..." : "Trocar foto"}
          <input type="file" accept="image/*" className="sr-only" disabled={pending} onChange={choose} />
        </label>
      </div>
      {hasOwnPhoto && (
        <Button variant="secondary" disabled={pending} onClick={() => startTransition(async () => setState(await guard(removePhoto, PHOTO_FAILURE)))}>
          Remover minha foto
        </Button>
      )}
      <Message state={state} />
    </div>
  );
}

export function ProfileForm({ name, timezone, zones }: { name: string; timezone: string; zones: string[] }) {
  const { state, pending, failed, form } = useFormAction(saveProfile, PROFILE_FAILURE);
  return (
    <form {...form} className="space-y-4">
      <Field label="Nome" name="display_name" defaultValue={name} maxLength={60} required autoComplete="nickname" />
      <div className="space-y-2">
        <label htmlFor="timezone" className="block text-label text-ink">
          Fuso horário
        </label>
        <select
          id="timezone"
          name="timezone"
          defaultValue={timezone}
          key={timezone}
          className="min-h-12 w-full rounded-md border border-line-strong bg-surface px-4 text-ink"
        >
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Salvando..." : failed ? "Tentar de novo" : "Salvar"}
      </Button>
      <Message state={state} />
    </form>
  );
}
