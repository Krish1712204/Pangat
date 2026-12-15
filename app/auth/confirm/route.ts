import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { errorCode } from "@/lib/auth/errors";
import { safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

// Where links in Supabase emails land (confirm sign up, reset password).
// - Default email templates (today): Supabase sends the person here with ?code=
//   and we swap it for a login (the "code exchange" / PKCE flow).
// - Edited templates (later, with custom SMTP): ?token_hash=...&type=...
// Afterwards we only redirect to a page on our own site.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    console.error("[auth/confirm] code exchange failed:", errorCode(error));
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      const target = type === "recovery" ? "/set-password" : next;
      return NextResponse.redirect(new URL(target, request.url));
    }
    console.error("[auth/confirm] token check failed:", errorCode(error));
  }

  // Expired, already used, or opened in a different browser.
  const failed =
    next === "/set-password" || type === "recovery"
      ? "/forgot-password?error=link"
      : "/sign-in?error=link";
  return NextResponse.redirect(new URL(failed, request.url));
}
