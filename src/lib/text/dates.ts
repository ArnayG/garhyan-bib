/**
 * Date parsing into CSL date objects. Never converts through UTC: a date is
 * taken as written, in its own time zone ("2021-03-04T23:30:00-05:00" is 4 March).
 */
import type { CslDate } from "../types";

type Parts = [number] | [number, number] | [number, number, number];

const MONTHS: Record<string, number> = {};
(
  [
    ["january jan janv januar enero ene gennaio genn janeiro januari januar", 1],
    ["february feb febr fevrier février februar febrero febbraio fevereiro februari", 2],
    ["march mar mars märz marz marzo março mrt maart", 3],
    ["april apr avril abril aprile", 4],
    ["may mai mayo maggio maio mei", 5],
    ["june jun juin juni junio giugno junho", 6],
    ["july jul juil juillet juli julio luglio julho", 7],
    ["august aug aout août agosto ago augustus", 8],
    ["september sep sept septembre settembre septiembre setembro set", 9],
    ["october oct okt octobre oktober octubre ottobre outubro", 10],
    ["november nov novembre noviembre novembro", 11],
    ["december dec dez déc decembre décembre dezember diciembre dicembre dezembro dic", 12],
  ] as [string, number][]
).forEach(([names, n]) => names.split(" ").forEach((w) => (MONTHS[w] = n)));

const SEASONS: Record<string, number> = { spring: 1, summer: 2, autumn: 3, fall: 3, winter: 4 };
const SEASON_NAMES = ["", "Spring", "Summer", "Autumn", "Winter"];

const WEEKDAY = /\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday|rsday)?\b\.?,?/gi;
const JUNK = /^(n\.?\s?d\.?|no date|undated|unknown|date unknown|s\.\s?f\.|o\.\s?j\.|sans date|null|undefined|nan|invalid date|-+|\?+)$/i;
const RELATIVE = /\b(ago|yesterday|today|tomorrow|just now|last (week|month|year|night)|this (week|month|morning|evening)|recently|moments?)\b/i;

function daysInMonth(y: number, m: number): number {
  return [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

function maxYear(): number {
  return new Date().getFullYear() + 20;
}

/** Validate and trim parts so we never emit an impossible month or day. */
function valid(y: number, m?: number, d?: number): Parts | undefined {
  if (!Number.isInteger(y) || y < 0 || y > maxYear()) return undefined;
  if (m === undefined || !Number.isInteger(m) || m < 1 || m > 12) return [y];
  if (d === undefined || !Number.isInteger(d) || d < 1 || d > daysInMonth(y, m)) return [y, m];
  return [y, m, d];
}

function strict(y: number, m?: number, d?: number): Parts | undefined {
  const p = valid(y, m, d);
  if (!p) return undefined;
  if (m !== undefined && p.length < 2) return undefined;
  if (d !== undefined && p.length < 3) return undefined;
  return p;
}

function expandYear(yy: number): number {
  const cur = new Date().getFullYear() % 100;
  return yy <= cur + 1 ? 2000 + yy : 1900 + yy;
}

function monthOf(tok: string): number | undefined {
  return MONTHS[tok.toLowerCase().replace(/\.$/, "")];
}

/* ---------------- single-date parsing ---------------- */

function parseNumeric(s: string): Parts | undefined {
  let m: RegExpMatchArray | null;
  // ISO 8601 date or datetime (any zone): take the calendar date as written.
  if ((m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[T\s_]\d{1,2}(?::\d{2}){0,2}(?:[.,]\d+)?\s*(?:z|utc|gmt|[+-]\d{2}:?\d{2}|[a-z]{2,5})?)?$/i))) {
    return valid(+m[1], +m[2], m[3] ? +m[3] : undefined);
  }
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})(?:T\d{2}:?\d{2}(?::?\d{2})?(?:z|[+-]\d{2}:?\d{2})?)?$/i))) return strict(+m[1], +m[2], +m[3]);
  // Year first: 2021/03/04, 2021.03.04, 2021/3
  if ((m = s.match(/^(\d{4})[/.](\d{1,2})(?:[/.](\d{1,2}))?$/))) return strict(+m[1], +m[2], m[3] ? +m[3] : undefined);
  // M/D/Y (US) or D/M/Y when the first number cannot be a month; dots mean D.M.Y.
  if ((m = s.match(/^(\d{1,2})([/.\-])(\d{1,2})\2(\d{4}|\d{2})(?:[\sT,]+\d{1,2}:\d{2}.*)?$/))) {
    const a = +m[1], b = +m[3];
    const y = m[4].length === 2 ? expandYear(+m[4]) : +m[4];
    const dmy = m[2] === "." || a > 12;
    return dmy ? strict(y, b, a) : strict(y, a, b);
  }
  // M/YYYY
  if ((m = s.match(/^(\d{1,2})[/.\-](\d{4})$/))) return strict(+m[2], +m[1]);
  if ((m = s.match(/^(\d{3,4})$/))) return valid(+m[1]);
  return undefined;
}

function parseWords(s: string): Parts | undefined {
  // Drop time-of-day and zone: "10:00:00 GMT", "3:45 PM ET", "10.30am"
  const t = s
    .replace(/\b\d{1,2}[:.]\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:a\.?m\.?|p\.?m\.?)?(?:\s*(?:[+-]\d{2}:?\d{2}|\(?[A-Z]{1,5}\)?|z))?/gi, " ")
    .replace(/\b\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?)(?=\s|$)/gi, " ")
    .replace(/\b(?:gmt|utc)(?:[+-]\d{1,4}(?::\d{2})?)?\b/gi, " ")
    .replace(/[+-]\d{4}\b/g, " ")
    .replace(/(\d)(st|nd|rd|th)\b/gi, "$1")
    .replace(/\b(of|the|de|del|den|le|el|at|on)\b/gi, " ")
    .replace(/[,()]/g, " ")
    .replace(/(\d)\.(?=\s|$)/g, "$1") // German "3. März"
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return undefined;
  const toks = t.split(" ");
  let year: number | undefined, month: number | undefined, day: number | undefined;
  const nums: number[] = [];
  for (const raw of toks) {
    const tok = raw.replace(/\.$/, "");
    const mo = monthOf(tok);
    if (mo !== undefined && month === undefined) {
      month = mo;
      continue;
    }
    if (/^\d{4}$/.test(tok)) {
      if (year !== undefined) return undefined;
      year = +tok;
      continue;
    }
    if (/^\d{1,2}$/.test(tok)) {
      nums.push(+tok);
      continue;
    }
    if (/^'\d{2}$/.test(tok)) {
      year = expandYear(+tok.slice(1));
      continue;
    }
    // Ignore time-zone abbreviations and stray words like "Published"; reject anything long.
    if (/^[A-Z]{1,5}$/.test(tok)) continue;
    if (/^[a-z]+$/i.test(tok) && tok.length <= 12) continue;
    return undefined;
  }
  if (month === undefined) return undefined;
  if (nums.length > 1) {
    if (year === undefined && nums.length === 2) {
      // "March 3 21" — assume day then 2-digit year
      day = nums[0];
      year = expandYear(nums[1]);
    } else return undefined;
  } else if (nums.length === 1) day = nums[0];
  if (year === undefined) return undefined;
  return valid(year, month, day);
}

function parseSingle(s: string): Parts | undefined {
  return parseNumeric(s) ?? parseWords(s);
}

/* ---------------- ranges ---------------- */

const RANGE_SEP = /\s*(?:[–—]|\s-\s|\bto\b|\buntil\b|\bthrough\b|\/(?=\d{4}-))\s*/i;

function parseRange(s: string): [Parts, Parts] | undefined {
  let m: RegExpMatchArray | null;
  // 2019–2020, 1999-2000, 2019-20, 2019/2020
  if ((m = s.match(/^(\d{4})\s*(?:[–—/-]|\bto\b)\s*(\d{4}|\d{2})$/i))) {
    const a = +m[1];
    let b = +m[2];
    if (m[2].length === 2) {
      if (b <= 12 && s.includes("-")) return undefined; // ISO year-month
      b = Math.floor(a / 100) * 100 + b;
    }
    if (b <= a) return undefined;
    const pa = valid(a), pb = valid(b);
    return pa && pb ? [pa, pb] : undefined;
  }
  // ISO interval 2019-03-03/2019-03-05
  if ((m = s.match(/^(\d{4}(?:-\d{1,2}){0,2})\/(\d{4}(?:-\d{1,2}){0,2})$/))) {
    const a = parseNumeric(m[1]), b = parseNumeric(m[2]);
    return a && b ? [a, b] : undefined;
  }
  m = s.match(/^([a-z.]+)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2}),?\s+(\d{4})$/i);
  if (m && monthOf(m[1])) {
    const mo = monthOf(m[1])!;
    const a = valid(+m[4], mo, +m[2]), b = valid(+m[4], mo, +m[3]);
    return a?.length === 3 && b?.length === 3 && +m[3] > +m[2] ? [a, b] : undefined;
  }
  m = s.match(/^(\d{1,2})\s*[-–—]\s*(\d{1,2})\s+([a-z.]+),?\s+(\d{4})$/i);
  if (m && monthOf(m[3])) {
    const mo = monthOf(m[3])!;
    const a = valid(+m[4], mo, +m[1]), b = valid(+m[4], mo, +m[2]);
    return a?.length === 3 && b?.length === 3 && +m[2] > +m[1] ? [a, b] : undefined;
  }
  m = s.match(/^([a-z.]+)\s*[-–—/]\s*([a-z.]+),?\s+(\d{4})$/i);
  if (m && monthOf(m[1]) && monthOf(m[2])) return [[+m[3], monthOf(m[1])!], [+m[3], monthOf(m[2])!]];
  const parts = s.split(RANGE_SEP);
  if (parts.length !== 2 || !parts[0] || !parts[1]) return undefined;
  const [ls, rs] = parts;
  const right = parseSingle(rs);
  if (!right) return undefined;
  let left = parseSingle(ls);
  if (!left) {
    // Fill in from the right side: "March 3 – 5, 2021" → left "March 3"; "3 – 5 March 2021" → left "3".
    if (/^\d{1,2}$/.test(ls) && right.length === 3) left = valid(right[0], right[1], +ls);
    else {
      const lm = ls.match(/^([a-z.]+)(?:\s+(\d{1,2}))?$/i) ?? ls.match(/^(\d{1,2})\s+([a-z.]+)$/i);
      if (lm) {
        const monthTok = /^\d/.test(lm[1]) ? lm[2] : lm[1];
        const dayTok = /^\d/.test(lm[1]) ? lm[1] : lm[2];
        const mo = monthOf(monthTok);
        if (mo) left = valid(right[0], mo, dayTok ? +dayTok : undefined);
      }
    }
  }
  if (!left) return undefined;
  if (cmp(left, right) >= 0) return undefined;
  return [left, right];
}

function cmp(a: Parts, b: Parts): number {
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    if (x !== y) return x - y;
  }
  return 0;
}

/* ---------------- public API ---------------- */

/**
 * Parse almost any human or machine date into CSL. Returns undefined for
 * "n.d.", relative phrases ("2 hours ago") and unparseable junk. "In press" /
 * "forthcoming" are kept as a literal.
 */
export function parseDate(raw: string | number | undefined | null): CslDate | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "number") return fromTimestamp(raw);
  let s = String(raw)
    .replace(/[   ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s || JUNK.test(s)) return undefined;
  if (/^(in press|forthcoming|in preparation|submitted|accepted|under review|preprint)$/i.test(s)) {
    return { literal: s.toLowerCase() === "in press" ? "in press" : s };
  }
  if (RELATIVE.test(s)) return undefined;

  // Unix timestamps (seconds or milliseconds).
  if (/^\d{9,13}$/.test(s)) return fromTimestamp(Number(s));

  s = s
    .replace(/^(?:(?:first\s+)?published|posted|updated|last\s+(?:updated|modified|reviewed)|modified|date|created|issued|released|copyright|©|\(c\))\s*(?:on|at)?\s*[:\-]?\s*/i, "")
    .replace(/^[[(]+|[\])]+$/g, "")
    .trim();
  s = s.replace(/[.;]+$/, "").trim();

  let circa = false;
  const c = s.match(/^(?:c\.|ca\.|c(?=\s*\d)|circa|approx(?:imately|\.)?|around|about|~)\s*/i);
  if (c) {
    circa = true;
    s = s.slice(c[0].length).trim();
  }
  if (/\?$/.test(s) && /^\d{4}\?$/.test(s)) {
    circa = true;
    s = s.slice(0, -1);
  }

  s = s.replace(WEEKDAY, " ").replace(/\s+/g, " ").trim();
  if (!s) return undefined;

  // Seasons
  const sm = s.match(/^(spring|summer|autumn|fall|winter)\s*,?\s*(\d{4})$/i) ?? s.match(/^(\d{4})\s*,?\s*(spring|summer|autumn|fall|winter)$/i);
  if (sm) {
    const season = SEASONS[(/^\d/.test(sm[1]) ? sm[2] : sm[1]).toLowerCase()];
    const year = +(/^\d/.test(sm[1]) ? sm[1] : sm[2]);
    const p = valid(year);
    if (!p) return undefined;
    return withCirca({ "date-parts": [p], season }, circa);
  }

  // PubMed-style "2020 Dec 17;383(25):2439" — the date is before the semicolon.
  if (/;/.test(s)) s = s.split(";")[0].trim();
  if (/^\d{4}\s*[–—/-]\s*\d{2,4}$/.test(s)) {
    const yr = parseRange(s);
    if (yr) return withCirca({ "date-parts": yr }, circa);
  }
  const single = parseSingle(s);
  if (single) return withCirca({ "date-parts": [single] }, circa);
  const range = parseRange(s);
  if (range) return withCirca({ "date-parts": range }, circa);

  // Last resort: a short string with exactly one plausible year ("Copyright 2019 Acme Inc.").
  const years = s.match(/\b(1[5-9]\d{2}|20\d{2})\b/g);
  if (years && years.length === 1 && s.length <= 40 && !/\d{5,}/.test(s)) {
    const p = valid(+years[0]);
    if (p && p[0] <= new Date().getFullYear() + 1) return withCirca({ "date-parts": [p] }, circa);
  }
  return undefined;
}

function withCirca(d: CslDate, circa: boolean): CslDate {
  if (circa) d.circa = true;
  return d;
}

function fromTimestamp(n: number): CslDate | undefined {
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const ms = n >= 1e11 ? n : n * 1000;
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  if (y < 1971 || y > maxYear()) return undefined;
  return { "date-parts": [[y, dt.getUTCMonth() + 1, dt.getUTCDate()]] };
}

/** Today's date in the user's local time zone. */
export function today(): CslDate {
  const d = new Date();
  return { "date-parts": [[d.getFullYear(), d.getMonth() + 1, d.getDate()]] };
}

function partsToIso(p: (number | string)[]): string {
  return p.map((x, i) => (i === 0 ? String(x) : String(x).padStart(2, "0"))).join("-");
}

/**
 * CslDate → text for an edit field: "YYYY", "YYYY-MM", "YYYY-MM-DD", a range
 * "YYYY-MM-DD/YYYY-MM-DD", "Spring 2020", "c. 1850", or the literal.
 */
export function dateToInput(d: CslDate | undefined): string {
  if (!d) return "";
  const dp = d["date-parts"];
  const p = dp?.[0];
  if (!p || !p.length || p[0] === "" || p[0] === undefined) return d.literal ?? d.raw ?? "";
  let out: string;
  const season = d.season !== undefined ? Number(d.season) : undefined;
  if (season && season >= 1 && season <= 4 && p.length === 1) out = `${SEASON_NAMES[season]} ${p[0]}`;
  else out = partsToIso(p);
  if (dp && dp.length > 1 && dp[1]?.length) out += "/" + partsToIso(dp[1]);
  if (d.circa) out = "c. " + out;
  return out;
}

/** Inverse of dateToInput; also accepts free text like "March 3, 2021". */
export function inputToDate(s: string): CslDate | undefined {
  return parseDate(s);
}

/** The (first) year of a CSL date, if any. */
export function dateYear(d: CslDate | undefined): number | undefined {
  const y = d?.["date-parts"]?.[0]?.[0];
  if (y !== undefined && y !== "" && Number.isFinite(Number(y))) return Number(y);
  const lit = (d?.literal ?? d?.raw ?? "").match(/(?<!\d)(\d{4})(?!\d)/);
  return lit ? Number(lit[1]) : undefined;
}
