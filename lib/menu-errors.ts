// Turns database errors from menu work into plain sentences.
// Never shows the raw message to the owner; logs only the code.

type DbError = { code?: unknown; message?: unknown } | null | undefined;

export function dbCode(error: DbError): string {
  return typeof error?.code === "string" && error.code ? error.code : "unknown";
}

export function menuDbMessage(error: DbError, where: string, duplicate?: string): string {
  const code = dbCode(error);
  const message = typeof error?.message === "string" ? error.message : "";
  console.error(`[menu] ${where} failed:`, code);

  if (code === "23505") return duplicate ?? "That name is already used. Choose another one.";
  if (code === "23503") return "A section or station it uses no longer exists. Please refresh the page.";
  if (code === "23514") return "A price or name is not allowed. Check it and try again.";
  if (code === "22P02") return "Something on this screen is out of date. Please refresh the page.";
  if (code === "42501" || code === "PGRST301" || /not allowed/i.test(message)) {
    return "You are not allowed to do this. Only the owner can make this change.";
  }
  if (/fetch failed|network|timeout/i.test(message) || code === "unknown") {
    return "Could not reach the database. Check your internet and try again.";
  }
  return "Something went wrong. Please try again.";
}
