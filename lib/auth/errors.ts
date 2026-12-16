// Turns Supabase errors into plain sentences. Never shows the raw message.
import { CLOSED_MESSAGE } from "./signup-gate.ts";

type AnyError = { code?: unknown; status?: unknown; message?: unknown } | null | undefined;

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "Email or password is wrong.",
  email_not_confirmed: "Please confirm your email first. Check your inbox.",
  user_already_exists: "This email already has an account. Sign in instead.",
  email_exists: "This email already has an account. Sign in instead.",
  weak_password: "This password is too easy to guess. Try a longer one.",
  same_password: "Your new password must be different from your old one.",
  email_address_invalid: "This email does not look right. Check it and try again.",
  over_email_send_rate_limit: "Too many emails were sent. Please wait a few minutes and try again.",
  over_request_rate_limit: "Too many tries. Please wait a few minutes and try again.",
  reauthentication_needed: "For your safety, please sign out, sign in again, then set your password.",
  session_not_found: "You were signed out. Please sign in again.",
  session_expired: "You were signed out. Please sign in again.",
  user_banned: "This account is blocked. Ask your restaurant owner.",
  signup_disabled: CLOSED_MESSAGE,
  email_provider_disabled: CLOSED_MESSAGE,
};

export function authMessage(error: AnyError): string {
  const code = typeof error?.code === "string" ? error.code : "";
  if (AUTH_MESSAGES[code]) return AUTH_MESSAGES[code];
  if (error?.status === 429) return AUTH_MESSAGES.over_request_rate_limit;
  return "Something went wrong. Please try again.";
}

export function errorCode(error: AnyError): string {
  return typeof error?.code === "string" && error.code ? error.code : "unknown";
}
