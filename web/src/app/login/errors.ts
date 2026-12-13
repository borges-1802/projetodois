const MESSAGES = {
  not_allowed:
    "Esta conta Google não tem acesso. Entre com o e-mail correto.",
  auth: "Não foi possível entrar agora. Tente de novo.",
} as const;

export function loginErrorMessage(code: unknown): string | null {
  if (typeof code !== "string") return null;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code as keyof typeof MESSAGES] : MESSAGES.auth;
}
