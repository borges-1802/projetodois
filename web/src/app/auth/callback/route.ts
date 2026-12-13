import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const codeSchema = z.string().min(1).max(512);

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const loginUrl = (error: string) => NextResponse.redirect(`${origin}/login?error=${error}`);

  if (searchParams.get("error")) {
    return loginUrl("not_allowed");
  }

  const code = codeSchema.safeParse(searchParams.get("code"));
  if (!code.success) {
    return loginUrl("auth");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code.data);
  if (error) {
    return loginUrl("auth");
  }

  const { data: allowed } = await supabase.rpc("am_i_allowed");
  if (allowed !== true) {
    await supabase.auth.signOut();
    return loginUrl("not_allowed");
  }

  return NextResponse.redirect(`${origin}/`);
}
