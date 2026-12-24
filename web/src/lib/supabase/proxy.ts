import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from "./env";

const PUBLIC_PATHS = ["/login", "/auth/callback"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Redireciona sem perder os cookies e cabeçalhos que o Supabase acabou de renovar.
function redirectTo(request: NextRequest, pathname: string, from: NextResponse) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  from.headers.forEach((value, key) => {
    if (key.toLowerCase() === "cache-control") redirect.headers.set(key, value);
  });
  return redirect;
}

// Renova a sessão do Supabase a cada requisição e manda visitantes para o login. O e-mail liberado é conferido
// no callback, ao abrir /login com sessão (quem foi bloqueado depois é deslogado aqui) e pelo RLS em toda consulta.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  if (!isSupabaseConfigured()) {
    if (request.nextUrl.pathname === "/login") return response;
    return redirectTo(request, "/login", response);
  }

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers ?? {}).forEach(([key, value]) =>
          response.headers.set(key, value),
        );
      },
    },
  });

  // Não colocar código entre createServerClient e getClaims: pode deslogar o usuário à toa.
  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;

  if (!isLoggedIn && !isPublic(pathname)) {
    return redirectTo(request, "/login", response);
  }

  if (isLoggedIn && pathname === "/login") {
    const { data: session } = await supabase.auth.getUser();
    if (!session.user) {
      await supabase.auth.signOut({ scope: "local" });
      return response;
    }
    const { data: allowed } = await supabase.rpc("am_i_allowed");
    if (allowed === true) return redirectTo(request, "/", response);
    await supabase.auth.signOut();
    return response;
  }

  return response;
}
