/** Duplicate detection for bibliography entries. */
import type { CslItem, CslName } from "../types";
import { normalizeDoi, normalizeUrl, toIsbn13, normalizeArxiv } from "./identifiers";
import { dateYear } from "./dates";

const STOPWORDS = new Set(
  "a an the and or of in on at to for from by with as is are was be into via its it this that their our your vs versus de la le les des du el los las und der die das".split(" "),
);

/**
 * Lowercase, strip diacritics, HTML, punctuation and extra whitespace so that
 * "The Café: A <i>Study</i>!" and "the cafe a study" compare equal.
 */
export function normalizeTitleForCompare(s: string): string {
  return (s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|#38);/gi, "&")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/æ/gi, "ae")
    .replace(/œ/gi, "oe")
    .replace(/ø/gi, "o")
    .replace(/ł/gi, "l")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’‘`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokens(norm: string): string[] {
  const all = norm.split(" ").filter(Boolean);
  const content = all.filter((t) => !STOPWORDS.has(t));
  return content.length ? content : all;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  let cur = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

function tokenSim(a: string, b: string): number {
  if (a === b) return 1;
  if (/\d/.test(a) || /\d/.test(b)) return 0; // numbers must match exactly
  // Singular/plural and US/UK spelling ("behavior"/"behaviour") count as near-matches.
  if (a.length >= 4 && b.length >= 4) {
    const r = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
    if (r >= 0.8) return r;
  }
  return 0;
}

/** Soft token Dice coefficient: tokens match exactly or by small edit distance. */
function softDice(ta: string[], tb: string[]): number {
  if (!ta.length || !tb.length) return 0;
  const used = new Array(tb.length).fill(false);
  let score = 0;
  for (const x of ta) {
    let best = 0, bi = -1;
    for (let j = 0; j < tb.length; j++) {
      if (used[j]) continue;
      const s = tokenSim(x, tb[j]);
      if (s > best) {
        best = s;
        bi = j;
        if (s === 1) break;
      }
    }
    if (bi >= 0) {
      used[bi] = true;
      score += best;
    }
  }
  return (2 * score) / (ta.length + tb.length);
}

/**
 * Similarity of two titles in [0, 1], robust to case, punctuation, diacritics,
 * stopwords, small typos and word-level spelling variants. The max of a soft
 * token Dice score and a character-level Levenshtein ratio.
 */
export function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitleForCompare(a);
  const nb = normalizeTitleForCompare(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = tokens(na), tb = tokens(nb);
  if (ta.join(" ") === tb.join(" ")) return 0.99;
  const dice = softDice(ta, tb);
  // Different numbers ("Climate change 2021" vs "… 2022", "Part 1" vs "Part 2") mean different works.
  const nums = (t: string[]) => t.filter((x) => /\d/.test(x)).sort().join(" ");
  if (nums(ta) !== nums(tb)) return Math.min(dice, 0.8);
  const ca = ta.join(""), cb = tb.join("");
  const lev = 1 - levenshtein(ca, cb) / Math.max(ca.length, cb.length);
  return Math.max(0, Math.min(1, Math.max(dice, lev)));
}

/* ------------------------------------------------------------------ */

function familyOf(n: CslName | undefined): string | undefined {
  if (!n) return undefined;
  const f = n.family ?? n.literal;
  return f ? normalizeTitleForCompare(f) : undefined;
}

function firstAuthors(item: CslItem): CslName[] {
  return (item.author?.length ? item.author : item.editor ?? []) as CslName[];
}

/** First-author family names overlap (either first author appears among the other's authors). */
function authorsOverlap(a: CslItem, b: CslItem): boolean | undefined {
  const aa = firstAuthors(a), bb = firstAuthors(b);
  if (!aa.length || !bb.length) return undefined;
  const fa = familyOf(aa[0]), fb = familyOf(bb[0]);
  if (!fa || !fb) return undefined;
  if (fa === fb) return true;
  const famA = new Set(aa.map(familyOf).filter(Boolean) as string[]);
  const famB = new Set(bb.map(familyOf).filter(Boolean) as string[]);
  if (famB.has(fa) || famA.has(fb)) return true;
  // Tolerate particles / diacritics differences ("van gogh" vs "gogh").
  return fa.endsWith(" " + fb) || fb.endsWith(" " + fa);
}

function isbns(item: CslItem): string[] {
  const raw = String(item.ISBN ?? "");
  if (!raw) return [];
  return raw
    .split(/[,;]|\s(?=(?:97[89])?\d)/)
    .map((x) => toIsbn13(x.trim()))
    .filter((x): x is string => !!x);
}

function str(v: unknown): string {
  return v === undefined || v === null ? "" : String(v).trim();
}

function arxivOf(item: CslItem): string | undefined {
  const cand = [str(item.number), str(item.URL), str(item.DOI), str((item as Record<string, unknown>).arxiv)];
  for (const c of cand) {
    if (!c) continue;
    const a = normalizeArxiv(c);
    if (a) return a.replace(/v\d+$/, "").toLowerCase();
  }
  return undefined;
}

const PART_TYPES = new Set(["chapter", "entry", "entry-dictionary", "entry-encyclopedia", "paper-conference"]);

/**
 * Return the id of an existing item that is the same work as `item`, or
 * undefined. Matches by DOI, ISBN (10/13-equivalent), PMID, PMCID, arXiv id,
 * normalized URL, or a near-identical title with the same year and an
 * overlapping first author.
 */
export function findDuplicate(item: CslItem, items: CslItem[]): string | undefined {
  const doi = item.DOI ? normalizeDoi(str(item.DOI)) : undefined;
  const pmid = str(item.PMID).replace(/\D/g, "");
  const pmcid = str(item.PMCID).toUpperCase().replace(/^(?!PMC)/, "PMC");
  const isb = isbns(item);
  const arx = arxivOf(item);
  const url = item.URL ? normalizeUrl(str(item.URL), { forCompare: true }) : "";
  const year = dateYear(item.issued);
  const title = str(item.title);

  let titleMatch: string | undefined;
  for (const x of items) {
    if (!x || x === item || (x.id && x.id === item.id)) continue;
    const xdoi = x.DOI ? normalizeDoi(str(x.DOI)) : undefined;
    if (doi && xdoi) {
      if (doi === xdoi) return x.id;
      continue; // different DOIs → different works, whatever else matches
    }
    if (pmid && pmid === str(x.PMID).replace(/\D/g, "")) return x.id;
    if (item.PMCID && x.PMCID && pmcid === str(x.PMCID).toUpperCase().replace(/^(?!PMC)/, "PMC")) return x.id;
    if (arx && arx === arxivOf(x)) return x.id;

    const sameTitle = !!title && !!x.title && titleSimilarity(title, str(x.title)) >= 0.92;
    if (isb.length) {
      const xi = isbns(x);
      if (xi.some((i) => isb.includes(i))) {
        // Chapters of one book share its ISBN: require the titles to agree too.
        if (!(PART_TYPES.has(item.type) || PART_TYPES.has(x.type)) || sameTitle) return x.id;
      }
    }
    if (url && x.URL && url === normalizeUrl(str(x.URL), { forCompare: true })) {
      if (!(PART_TYPES.has(item.type) || PART_TYPES.has(x.type)) || sameTitle || !title || !x.title) return x.id;
    }

    if (!titleMatch && sameTitle) {
      const xy = dateYear(x.issued);
      const overlap = authorsOverlap(item, x);
      if (overlap === false) continue;
      if (year !== undefined && xy !== undefined) {
        if (year !== xy) continue;
      } else if (titleSimilarity(title, str(x.title)) < 0.97 || overlap === undefined) {
        continue; // missing year: demand a near-exact title and matching authors
      }
      if (overlap === undefined && titleSimilarity(title, str(x.title)) < 0.97) continue;
      titleMatch = x.id;
    }
  }
  return titleMatch;
}
