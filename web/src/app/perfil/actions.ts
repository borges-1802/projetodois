"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { reencodeAvatar } from "@/lib/profile/image";
import { AVATAR_BUCKET } from "@/lib/profile/photo";
import { PHOTO_ERROR, PHOTO_MAX_BYTES, PROFILE_ERROR, profileSchema } from "@/lib/profile/schema";
import { requireSession } from "@/lib/subjects/load";

export type ProfileState = { message: string; ok?: boolean } | null;

export async function saveProfile(_previous: ProfileState, formData: FormData): Promise<ProfileState> {
  const parsed = profileSchema.safeParse({
    display_name: formData.get("display_name"),
    timezone: formData.get("timezone"),
  });
  if (!parsed.success) return { message: parsed.error.issues[0].message };

  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase.from("profiles").update(parsed.data).eq("user_id", userId).select("user_id");
  if (error || data?.length !== 1) return { message: PROFILE_ERROR };
  refresh();
  return { message: "Perfil salvo.", ok: true };
}

async function currentPath(supabase: Awaited<ReturnType<typeof requireSession>>["supabase"], userId: string) {
  const { data, error } = await supabase.from("profiles").select("avatar_path").eq("user_id", userId).maybeSingle();
  return error || !data ? undefined : (data.avatar_path as string | null);
}

async function replacePhoto(path: string | null, userId: string, supabase: Awaited<ReturnType<typeof requireSession>>["supabase"]) {
  const previous = await currentPath(supabase, userId);
  if (previous === undefined) return false;
  const { data, error } = await supabase.from("profiles").update({ avatar_path: path }).eq("user_id", userId).select("user_id");
  if (error || data?.length !== 1) return false;
  // o arquivo antigo não fica guardado: se apagar falhar, sobra um arquivo sem uso, mas a troca vale
  if (previous) {
    const removed = await supabase.storage.from(AVATAR_BUCKET).remove([previous]);
    if (removed.error) console.error("perfil: a foto antiga não foi apagada", removed.error.message);
  }
  return true;
}

export async function uploadPhoto(formData: FormData): Promise<ProfileState> {
  const { supabase, userId } = await requireSession();
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0 || file.size > PHOTO_MAX_BYTES) return { message: PHOTO_ERROR };

  const image = await reencodeAvatar(Buffer.from(await file.arrayBuffer()));
  if (!image) return { message: PHOTO_ERROR };

  const path = `${userId}/${randomUUID()}.webp`;
  const upload = await supabase.storage.from(AVATAR_BUCKET).upload(path, image, { contentType: "image/webp" });
  if (upload.error) return { message: PROFILE_ERROR };

  if (!(await replacePhoto(path, userId, supabase))) {
    await supabase.storage.from(AVATAR_BUCKET).remove([path]);
    return { message: PROFILE_ERROR };
  }
  refresh();
  return { message: "Foto atualizada.", ok: true };
}

export async function removePhoto(): Promise<ProfileState> {
  const { supabase, userId } = await requireSession();
  if (!(await replacePhoto(null, userId, supabase))) return { message: PROFILE_ERROR };
  refresh();
  return { message: "Foto removida.", ok: true };
}
