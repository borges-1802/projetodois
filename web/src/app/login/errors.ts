import { danger, type NoticeMessage } from "@/lib/forms/notice";

export type LoginError = { message: NoticeMessage; retry: string };

const ERRORS = {
  not_allowed: {
    message: danger("Esta conta não tem acesso", "Entre com o e-mail correto."),
    retry: "Escolher outra conta",
  },
  auth: { message: danger("Não foi possível entrar agora", "Tente de novo em instantes."), retry: "Tentar de novo" },
} satisfies Record<string, LoginError>;

export function loginError(code: unknown): LoginError | null {
  if (typeof code !== "string") return null;
  return Object.hasOwn(ERRORS, code) ? ERRORS[code as keyof typeof ERRORS] : ERRORS.auth;
}
