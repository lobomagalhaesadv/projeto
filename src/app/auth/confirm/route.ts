import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Links de convite e de redefinição de senha enviados por e-mail.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

  const sb = await supabaseServer();
  let ok = false;
  if (token_hash && type) ok = !(await sb.auth.verifyOtp({ type, token_hash })).error;
  else if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;

  const dest = type === "invite" || type === "recovery" ? "/redefinir-senha" : next;
  return NextResponse.redirect(new URL(ok ? dest : "/login?motivo=link", origin));
}
