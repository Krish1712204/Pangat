// Same rule as restaurants.slug in supabase/schema.sql: ^[a-z0-9-]{2,40}$
export const SLUG_PATTERN = /^[a-z0-9-]{2,40}$/;

export const SLUG_RULE = "2 to 40 characters: small letters, numbers and dashes.";

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}
