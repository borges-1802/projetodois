export type NoticeMessage = { tone: "danger" | "warning" | "success"; title: string; detail?: string };

const tone =
  (tone: NoticeMessage["tone"]) =>
  (title: string, detail?: string): NoticeMessage => ({ tone, title, detail });

export const danger = tone("danger");
export const warning = tone("warning");
export const success = tone("success");

export const SAVE_FAILED = danger("Não foi possível salvar", "Tente de novo.");
export const ACTION_FAILED = danger("Não foi possível concluir", "Tente de novo.");
