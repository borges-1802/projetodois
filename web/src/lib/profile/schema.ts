import { z } from "zod";
import { SAVE_FAILED, warning } from "@/lib/forms/notice";
import { isPlainName } from "@/lib/subjects/schema";

export const PROFILE_ERROR = SAVE_FAILED;
export const PHOTO_ERROR = warning("Esta foto não pode ser usada", "Use JPG, PNG ou WebP de até 1 MB.");
export const PHOTO_MAX_BYTES = 1024 * 1024;

const isTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export const profileSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, "Informe o nome.")
    .max(60, "Use até 60 caracteres.")
    .refine(isPlainName, "Use só texto simples."),
  timezone: z.string().max(64).refine(isTimeZone, "Escolha um fuso da lista."),
});
