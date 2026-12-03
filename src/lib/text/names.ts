// STUB — replaced by the full implementation. Signatures are the contract.
import type { CslName } from "../types";
export function parseName(raw: string): CslName {
  const s = raw.trim();
  if (s.includes(",")) { const [family, given] = s.split(",", 2); return { family: family.trim(), given: given.trim() }; }
  const parts = s.split(/\s+/);
  if (parts.length === 1) return { literal: s };
  return { family: parts.pop()!, given: parts.join(" ") };
}
export function parseNames(raw: string | string[]): CslName[] {
  const list = Array.isArray(raw) ? raw : raw.split(/\s+and\s+|;|&/);
  return list.map((x) => x.trim()).filter(Boolean).map(parseName);
}
export function isOrganization(raw: string): boolean { return /\b(inc|university|association|organization|company|news)\b/i.test(raw); }
export function formatName(n: CslName): string { return n.literal ?? [n.given, n.family].filter(Boolean).join(" "); }
