// Requisições que alteram dados só valem se vierem do próprio site. POST e SameSite sozinhos não bastam
// contra CSRF: o navegador sempre manda o cabeçalho Origin num POST, então a falta dele também é recusada.
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // "null" (página isolada) ou texto inválido
  }
}
