type CspOptions = { dev: boolean; supabaseUrl: string };

export function buildCsp(nonce: string, { dev, supabaseUrl }: CspOptions): string {
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : "";
  const realtime = supabase.replace(/^http/, "ws");

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // só roda o que leva o nonce desta resposta (e o que esses scripts carregam)
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    // em desenvolvimento o Next injeta estilos sem nonce; um nonce aqui anularia o 'unsafe-inline'
    "style-src": ["'self'", dev ? "'unsafe-inline'" : `'nonce-${nonce}'`],
    // fotos: link temporário do Storage e a foto da conta Google
    "img-src": ["'self'", "blob:", "data:", supabase, "https://lh3.googleusercontent.com"],
    "font-src": ["'self'"],
    // REST/Auth e o WebSocket do Realtime
    "connect-src": ["'self'", supabase, realtime],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    // o login redireciona para o Supabase e o Google
    "form-action": ["'self'", supabase, "https://accounts.google.com"],
    "frame-ancestors": ["'none'"],
  };

  const policy = Object.entries(directives).map(([name, values]) => [name, ...values.filter(Boolean)].join(" "));
  if (!dev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}
