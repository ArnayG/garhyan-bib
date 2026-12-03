// STUB — replaced by the full implementation. Signatures are the contract.
export type TitleCaseRules = "apa" | "chicago" | "mla";
export function toTitleCase(s: string, _rules: TitleCaseRules = "chicago"): string { return s; }
export function toSentenceCase(s: string): string { return s; }
export function isShouting(s: string): boolean { return s.length > 8 && s === s.toUpperCase() && /[A-Z]/.test(s); }
