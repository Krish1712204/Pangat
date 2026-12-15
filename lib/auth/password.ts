// Same rule as the Supabase setting "Minimum password length".
export const MIN_PASSWORD = 8;
// Supabase cannot use more than 72 characters of a password.
export const MAX_PASSWORD = 72;

export const PASSWORD_RULE = `At least ${MIN_PASSWORD} characters.`;

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD) {
    return `Your password needs at least ${MIN_PASSWORD} characters.`;
  }
  if (password.length > MAX_PASSWORD) {
    return `Your password can have at most ${MAX_PASSWORD} characters.`;
  }
  return null;
}

export function emailProblem(email: string): string | null {
  if (!email) return "Enter your email.";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "This email does not look right. Check it and try again.";
  }
  return null;
}
