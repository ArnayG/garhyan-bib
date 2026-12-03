/** Shared helpers for building CSL items from provider data. */
import type { CslDate, CslItem, CslName, CslType } from "../types";
import { cleanItem, type CleanContext } from "../text/clean";
import { parseDate } from "../text/dates";
import { isShouting, toTitleCase } from "../text/casing";
import { decodeEntities } from "./html";

export const CSL_TYPES: ReadonlySet<string> = new Set<CslType>([
  "article", "article-journal", "article-magazine", "article-newspaper", "bill", "book", "broadcast", "chapter",
  "classic", "collection", "dataset", "document", "entry", "entry-dictionary", "entry-encyclopedia", "event",
  "figure", "graphic", "hearing", "interview", "legal_case", "legislation", "manuscript", "map", "motion_picture",
  "musical_score", "pamphlet", "paper-conference", "patent", "performance", "periodical", "personal_communication",
  "post", "post-weblog", "regulation", "report", "review", "review-book", "software", "song", "speech", "standard",
  "thesis", "treaty", "webpage",
]);

export function newId(): string {
  try {
    return globalThis.crypto.randomUUID();
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

/** Strip HTML / JATS / MathML markup, decode entities, collapse whitespace. */
export function stripMarkup(s: unknown): string {
  if (s == null) return "";
  const str = Array.isArray(s) ? String(s[0] ?? "") : String(s);
  return decodeEntities(
    str
      .replace(/<(?:mml:)?math\b[\s\S]*?<\/(?:mml:)?math>/gi, (m) => m.replace(/<[^>]+>/g, ""))
      .replace(/<\/?(?:jats:|mml:)?[a-z][\w:-]*\b[^>]*>/gi, "")
      .replace(/<\/?[a-z][\w:-]*\b[^>]*>/gi, ""),
  )
    .replace(/[ \s]+/g, " ")
    .trim();
}

/** First element of an array-or-scalar, as trimmed string. */
export function firstStr(v: unknown): string | undefined {
  if (v == null) return undefined;
  if (Array.isArray(v)) {
    for (const x of v) {
      const s = firstStr(x);
      if (s) return s;
    }
    return undefined;
  }
  if (typeof v === "object") return undefined;
  const s = stripMarkup(String(v));
  return s || undefined;
}

/** Fix ALL-CAPS titles, strip markup and a trailing period. */
export function tidyTitle(s: unknown, opts: { keepPeriod?: boolean } = {}): string | undefined {
  let t = stripMarkup(s);
  if (!t) return undefined;
  if (isShouting(t)) t = toTitleCase(t.toLowerCase());
  if (!opts.keepPeriod && t.endsWith(".") && !/(\.\.|\b[A-Z]\.[A-Z]\.|\betc\.|\bal\.|\bInc\.|\bCo\.|\bJr\.)$/.test(t)) t = t.slice(0, -1);
  return t || undefined;
}

/**
 * Parse a date string, keeping the calendar date as written in ISO strings
 * (avoids "2024-03-05T23:00:00-05:00" becoming March 6 in UTC).
 */
export function isoDate(raw: unknown): CslDate | undefined {
  if (raw == null) return undefined;
  if (typeof raw === "number" && raw > 1000 && raw < 3000) return { "date-parts": [[raw]] };
  const s = String(raw).trim();
  if (!s) return undefined;
  const m = s.match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?:[T\s]|$)/);
  if (m) {
    const parts: number[] = [Number(m[1])];
    if (m[2] && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
      parts.push(Number(m[2]));
      if (m[3] && Number(m[3]) >= 1 && Number(m[3]) <= 31) parts.push(Number(m[3]));
    }
    if (parts[0] < 1000 || parts[0] > 2999) return undefined;
    return { "date-parts": [parts] };
  }
  const compact = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return { "date-parts": [[Number(compact[1]), Number(compact[2]), Number(compact[3])]] };
  if (/^\d{4}\/\d{1,2}\/\d{1,2}/.test(s)) return isoDate(s.replace(/\//g, "-"));
  const d = parseDate(s);
  if (d?.["date-parts"]?.[0]?.[0]) {
    const y = Number(d["date-parts"][0][0]);
    if (y < 1000 || y > 2999) return undefined;
  }
  return d && (d["date-parts"] || d.literal) ? d : undefined;
}

export function dateYear(d: CslDate | undefined): number | undefined {
  const y = d?.["date-parts"]?.[0]?.[0];
  const n = Number(y);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function todayDate(): CslDate {
  const d = new Date();
  return { "date-parts": [[d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]] };
}

function dropEmpty(item: Record<string, unknown>) {
  for (const [k, v] of Object.entries(item)) {
    if (v == null) delete item[k];
    else if (typeof v === "string" && !v.trim()) delete item[k];
    else if (Array.isArray(v) && v.length === 0) delete item[k];
    else if (typeof v === "string") item[k] = v.trim();
  }
}

function tidyNames(list: unknown): CslName[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: CslName[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const n: CslName = {};
    for (const k of ["family", "given", "non-dropping-particle", "dropping-particle", "suffix", "literal"] as const) {
      const v = (raw as Record<string, unknown>)[k];
      if (typeof v === "string" && stripMarkup(v)) n[k] = stripMarkup(v);
    }
    if (!n.family && !n.literal && n.given) {
      n.literal = n.given;
      delete n.given;
    }
    if (n.family || n.literal) out.push(n);
  }
  return out.length ? out : undefined;
}

const NAME_FIELDS = ["author", "editor", "translator", "director", "container-author", "collection-editor", "composer", "interviewer", "recipient", "reviewed-author", "performer", "producer", "chair", "compiler", "contributor", "curator", "editorial-director", "executive-producer", "guest", "host", "illustrator", "narrator", "organizer", "original-author", "script-writer", "series-creator"];

/** Final pass for every item we return: id, valid type, tidy fields, cleanItem. */
export function finalize(item: Partial<CslItem>, ctx: CleanContext = {}): CslItem {
  const it = { ...item } as Record<string, unknown>;
  it.id = newId();
  if (typeof it.type !== "string" || !CSL_TYPES.has(it.type)) it.type = it.URL && !it.DOI ? "webpage" : "document";
  for (const f of NAME_FIELDS) {
    if (f in it) {
      const names = tidyNames(it[f]);
      if (names) it[f] = names;
      else delete it[f];
    }
  }
  for (const f of ["title", "container-title", "collection-title", "publisher", "publisher-place", "event-title", "genre", "medium"]) {
    if (typeof it[f] === "string") it[f] = stripMarkup(it[f]);
  }
  if (typeof it.abstract === "string") {
    let a = stripMarkup(it.abstract).replace(/^(Abstract|Summary)[:.\s]+/i, "");
    if (a.length > 1500) a = a.slice(0, 1500).replace(/\s+\S*$/, "") + "…";
    it.abstract = a;
  }
  for (const f of ["volume", "issue", "number", "edition", "number-of-pages", "page"]) {
    if (typeof it[f] === "number") it[f] = String(it[f]);
  }
  if (typeof it.DOI === "string") it.DOI = it.DOI.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "");
  dropEmpty(it);
  try {
    return cleanItem(it as CslItem, ctx);
  } catch {
    return it as CslItem;
  }
}

/** Merge b into a: fill only fields a lacks. */
export function fillMissing<T extends Record<string, unknown>>(a: T, b: Record<string, unknown> | undefined): T {
  if (!b) return a;
  for (const [k, v] of Object.entries(b)) {
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
    const cur = a[k];
    if (cur == null || cur === "" || (Array.isArray(cur) && !cur.length)) (a as Record<string, unknown>)[k] = v;
  }
  return a;
}

export function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}

const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "for", "to", "with", "by", "at", "from", "is", "are", "as", "its", "it", "de", "la", "le", "el", "und", "der", "die"]);

export function tokens(s: string, keepStop = false): string[] {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((t) => t && (keepStop || !STOP.has(t)));
}

/** Dice coefficient over content tokens, 0..1. */
export function tokenSimilarity(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.length || !B.length) return 0;
  const setB = new Map<string, number>();
  for (const t of B) setB.set(t, (setB.get(t) ?? 0) + 1);
  let inter = 0;
  for (const t of A) {
    const c = setB.get(t);
    if (c) {
      inter++;
      setB.set(t, c - 1);
    }
  }
  return (2 * inter) / (A.length + B.length);
}
