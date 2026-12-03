// STUB — replaced by the full implementation. Signatures are the contract.
import type { CslDate } from "../types";
export function parseDate(raw: string | undefined | null): CslDate | undefined {
  if (!raw) return undefined;
  const d = new Date(raw);
  if (isNaN(+d)) return { literal: raw };
  return { "date-parts": [[d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]] };
}
export function today(): CslDate { const d = new Date(); return { "date-parts": [[d.getFullYear(), d.getMonth() + 1, d.getDate()]] }; }
/** CslDate → "YYYY", "YYYY-MM" or "YYYY-MM-DD" (or the literal) for an edit field. */
export function dateToInput(d: CslDate | undefined): string {
  const p = d?.["date-parts"]?.[0];
  if (!p) return d?.literal ?? "";
  return p.map((x, i) => (i === 0 ? String(x) : String(x).padStart(2, "0"))).join("-");
}
/** Inverse of dateToInput; also accepts free text like "March 3, 2021". */
export function inputToDate(s: string): CslDate | undefined { return parseDate(s); }
