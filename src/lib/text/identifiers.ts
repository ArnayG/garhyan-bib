// STUB — replaced by the full implementation. Signatures are the contract.
import type { Identifier } from "../types";
export function normalizeDoi(s: string): string | undefined {
  const m = s.match(/10\.\d{4,9}\/\S+/);
  return m ? m[0].replace(/[.,;)\]]+$/, "").toLowerCase() : undefined;
}
export function validIsbn(s: string): boolean { return /^(\d{9}[\dX]|\d{13})$/.test(s.replace(/[-\s]/g, "")); }
export function isbn10to13(isbn10: string): string { return isbn10; }
export function detectIdentifier(input: string): Identifier {
  const q = input.trim();
  const doi = normalizeDoi(q);
  if (doi) return { kind: "doi", value: doi };
  if (validIsbn(q)) return { kind: "isbn", value: q.replace(/[-\s]/g, "") };
  if (/^https?:\/\//i.test(q)) return { kind: "url", value: q };
  return { kind: "search", value: q };
}
