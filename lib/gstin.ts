// GSTIN: India's 15-character GST number. No imports, so Node's test runner
// can load it directly.
//
//   27  AAPFU0939F  1   Z   V
//   |   |           |   |   check character (mod 36)
//   |   |           |   always Z
//   |   |           entity number, 1-9 or A-Z
//   |   PAN: 5 letters, 4 digits, 1 letter
//   state code: 01 to 38, or 97 (other territory), 99 (centre)

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const PATTERN = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/;

/** Fixes small letters and spaces: " 27aapfu 0939f1zv " -> "27AAPFU0939F1ZV". */
export function normalizeGstin(input: string): string {
  return input.replace(/[\s-]+/g, "").toUpperCase();
}

/** The official check character for the first 14 characters. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = CHARS.indexOf(first14[i]);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export type GstinCheck = { ok: true; gstin: string } | { ok: false; error: string };

/** Empty is allowed (no GSTIN). Anything else must be a real-looking GSTIN. */
export function checkGstin(input: string): GstinCheck {
  const gstin = normalizeGstin(input);
  if (gstin === "") return { ok: true, gstin: "" };
  if (gstin.length !== 15) {
    return { ok: false, error: `A GSTIN has 15 characters. This one has ${gstin.length}.` };
  }
  const match = PATTERN.exec(gstin);
  if (!match) {
    return {
      ok: false,
      error: "This GSTIN does not look right. It should be like 27AAPFU0939F1ZV: state code, PAN, a number, Z, and a check character.",
    };
  }
  const state = Number(match[1]);
  if (!((state >= 1 && state <= 38) || state === 97 || state === 99)) {
    return { ok: false, error: `${match[1]} is not an Indian state code. A GSTIN starts with your state's code, like 27 for Maharashtra.` };
  }
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return { ok: false, error: "This GSTIN has a typing mistake: its last character does not match. Please check it against your GST certificate." };
  }
  return { ok: true, gstin };
}
