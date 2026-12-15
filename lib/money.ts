// Money is whole paise everywhere (Rs 1 = 100 paise). See CLAUDE.md rule 6.
// This file has no imports so Node's test runner can load it directly.

/** The highest price we accept for one dish or option: Rs 99,999.99. */
export const MAX_PAISE = 9_999_999;

export type RupeeParse =
  | { ok: true; paise: number }
  | { ok: false; error: string };

// Whole rupees, written plainly (2500), with Western commas (125,000)
// or Indian commas (1,25,000). Then at most 2 digits after the point.
const RUPEES =
  /^(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.(\d{1,2}))?$/;

/**
 * Turns what the owner typed in rupees into whole paise, using only text,
 * never floating point maths, so "0.29" is exactly 29 paise.
 * Refuses empty, zero (unless allowZero), negative and unclear prices.
 */
export function parseRupees(
  input: unknown,
  options: { allowZero?: boolean } = {},
): RupeeParse {
  if (typeof input !== "string") return { ok: false, error: "Type a price." };

  let text = input.trim();
  // Allow a rupee sign or "Rs" in front, and the Indian "/-" at the end.
  text = text.replace(/^(?:₹|rs\.?|inr)\s*/i, "").replace(/\s*\/-$/, "").trim();

  if (text === "") return { ok: false, error: "Type a price." };
  if (/^[-−–]/.test(text) || /^(?:₹|rs\.?|inr)?\s*[-−–]/i.test(input.trim())) {
    return { ok: false, error: "A price cannot be negative." };
  }

  const match = RUPEES.exec(text);
  if (!match) {
    if (/^[\d,]*\.\d{3,}$/.test(text)) {
      return { ok: false, error: "Use at most 2 digits after the point, like 249.50." };
    }
    return { ok: false, error: "Type the price in rupees, like 250 or 249.50." };
  }

  const whole = match[1].replace(/,/g, "").replace(/^0+(?=\d)/, "");
  if (whole.length > 5) return { ok: false, error: "The price must be at most ₹99,999.99." };
  const fraction = (match[2] ?? "").padEnd(2, "0");

  const paise = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(paise)) {
    return { ok: false, error: "Type the price in rupees, like 250 or 249.50." };
  }
  if (paise === 0 && !options.allowZero) {
    return { ok: false, error: "The price must be more than ₹0." };
  }
  if (paise > MAX_PAISE) return { ok: false, error: "The price must be at most ₹99,999.99." };
  return { ok: true, paise };
}

/** Paise to the text we put back in an edit box: 25050 -> "250.50", 25000 -> "250". */
export function paiseToInput(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rest = paise % 100;
  return rest ? `${rupees}.${String(rest).padStart(2, "0")}` : String(rupees);
}

/** Paise to rupees for showing, like the demo: Rs 260, Rs 1,25,000, Rs 249.50. */
export function formatRupees(paise: number): string {
  const rupees = Math.trunc(paise / 100).toLocaleString("en-IN");
  const rest = paise % 100;
  return rest ? `₹${rupees}.${String(rest).padStart(2, "0")}` : `₹${rupees}`;
}
