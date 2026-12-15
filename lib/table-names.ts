// Table names: reading what the owner typed, and sorting naturally.
// No imports, so Node's test runner can load it directly.

export const MAX_TABLE_NAME = 30;
export const MAX_TABLES_AT_ONCE = 100;

export type TableNames =
  | { ok: true; names: string[]; repeated: string[] }
  | { ok: false; error: string };

const HOW = "Type one name like Table 1, a range like Table 1 to 10, or names with commas like Bar 1, Bar 2.";

/** No spaces at the ends, single spaces inside. */
export function cleanLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ");
}

/** For comparing: ignores capital letters and extra spaces. */
export function labelKey(label: string): string {
  return cleanLabel(label).toLowerCase();
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Natural order: Table 2 before Table 10. */
export function compareLabels(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

export function labelProblem(label: string): string | null {
  if (!label) return "Type a table name.";
  if (label.length > MAX_TABLE_NAME) return `"${label}" is too long. Keep table names under ${MAX_TABLE_NAME} letters.`;
  if (/[\u0000-\u001f\u007f]/.test(label)) return "Table names cannot have special hidden characters.";
  return null;
}

// "Table 1 to 10", "Table 1-10", "Table 1 to Table 10", "1 to 12".
const RANGE = /^(.*?)(\d+)\s*(?:to|-|–|—)\s*(.*?)(\d+)$/i;

/** Reads "Table 1 to 10", "Bar 1, Bar 2, Terrace" or one name. */
export function parseTableNames(input: unknown): TableNames {
  if (typeof input !== "string" || !input.trim()) return { ok: false, error: HOW };
  if (input.length > 2000) return { ok: false, error: "That is too much text at once. Add fewer tables." };

  const parts = input.split(",").map(cleanLabel).filter(Boolean);
  if (parts.length === 0) return { ok: false, error: HOW };

  const names: string[] = [];
  for (const part of parts) {
    const range = RANGE.exec(part);
    if (range) {
      const prefix = range[1];
      const secondPrefix = cleanLabel(range[3]);
      if (secondPrefix && labelKey(secondPrefix) !== labelKey(prefix)) {
        return { ok: false, error: `"${part}" is not clear. Write a range like Table 1 to 10.` };
      }
      if (range[2].length > 6 || range[4].length > 6) {
        return { ok: false, error: `The numbers in "${part}" are too big.` };
      }
      const from = Number(range[2]);
      const to = Number(range[4]);
      if (from > to) {
        return {
          ok: false,
          error: `"${part}" counts backwards. Did you mean ${cleanLabel(`${prefix}${to} to ${from}`)}?`,
        };
      }
      if (to - from + 1 > MAX_TABLES_AT_ONCE) {
        return { ok: false, error: `That is ${to - from + 1} tables. You can add at most ${MAX_TABLES_AT_ONCE} at once.` };
      }
      // "Table 01 to 10" keeps the leading zero: Table 01, Table 02 ... Table 10.
      const width = range[2].startsWith("0") ? range[2].length : 0;
      for (let n = from; n <= to; n += 1) names.push(cleanLabel(`${prefix}${String(n).padStart(width, "0")}`));
    } else {
      // Looks like a range that went wrong: "Table 1 to", "Table to 10", "1 -".
      if (/(?:^|\s)to(?:\s*\d*)$/i.test(part) || /[-–—]$/.test(part) || /^(?:to\b|[-–—])/i.test(part)) {
        return { ok: false, error: `"${part}" is not clear. Write a range like Table 1 to 10.` };
      }
      names.push(part);
    }
    if (names.length > MAX_TABLES_AT_ONCE) {
      return { ok: false, error: `That is more than ${MAX_TABLES_AT_ONCE} tables. You can add at most ${MAX_TABLES_AT_ONCE} at once.` };
    }
  }

  for (const name of names) {
    const problem = labelProblem(name);
    if (problem) return { ok: false, error: problem };
  }

  // The same name typed twice is added once.
  const seen = new Set<string>();
  const unique: string[] = [];
  const repeated: string[] = [];
  for (const name of names) {
    const key = labelKey(name);
    if (seen.has(key)) {
      if (!repeated.some((r) => labelKey(r) === key)) repeated.push(name);
    } else {
      seen.add(key);
      unique.push(name);
    }
  }
  return { ok: true, names: unique, repeated };
}

/** "Table 3", "Table 3 and Table 7", "Table 1, Table 2 and 9 more". */
export function listNames(names: string[], max = 6): string {
  if (names.length <= 1) return names.join("");
  if (names.length > max) return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
