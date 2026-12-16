// When the sign-up and password-reset forms may be used.
// No imports, so Node's test runner can load it directly.

export const CLOSED_MESSAGE = "New accounts are closed right now. Please contact us.";
export const SIGNUP_NOT_READY = "Sign-up is not ready on this site yet. Please try again later.";
export const RESET_NOT_READY = "Password reset is not ready on this site yet. Please try again later, or ask the restaurant owner.";

/** What Supabase says about sign-ups. null: we could not ask. */
export type AuthSettings = { signupOpen: boolean; confirmEmail: boolean } | null;

/** Supabase's public /auth/v1/settings answer. Anything unexpected: null. */
export function readAuthSettings(json: unknown): AuthSettings {
  if (!json || typeof json !== "object") return null;
  const s = json as { disable_signup?: unknown; mailer_autoconfirm?: unknown; external?: { email?: unknown } };
  if (typeof s.disable_signup !== "boolean") return null;
  return {
    signupOpen: !s.disable_signup && s.external?.email !== false,
    // "Confirm email" on: every sign-up sends an email with a link.
    confirmEmail: s.mailer_autoconfirm !== true,
  };
}

export type GateState = { open: true } | { open: false; message: string };

/**
 * siteReady: SITE_URL is set and correct. Without it no email may be sent,
 * because its link would be wrong. A sign-up with "Confirm email" off sends
 * no email, so it may still go ahead.
 */
export function signUpGate(settings: AuthSettings, siteReady: boolean): GateState {
  if (settings && !settings.signupOpen) return { open: false, message: CLOSED_MESSAGE };
  if (!siteReady && (settings === null || settings.confirmEmail)) return { open: false, message: SIGNUP_NOT_READY };
  return { open: true };
}
