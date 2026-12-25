import type { Metadata } from "next";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { CleanUrl } from "./clean-url";
import { loginError } from "./errors";
import { LoginScreen } from "./login-screen";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <CleanUrl />
      <LoginScreen configured={isSupabaseConfigured()} error={loginError((await searchParams).error)} />
    </>
  );
}
