/**
 * Clean up a CSL-JSON item coming from metadata scraping / APIs, and report
 * missing or suspicious fields per item type.
 */
import type { CslItem, CslName, CslDate } from "../types";
import { normalizeDoi, normalizeUrl, validIsbn, normalizeIsbn, validIssn } from "./identifiers";
import { fixShouting, isShouting } from "./casing";
import { dedupeNames, fixNameCase, isOrganization } from "./names";
import { parseDate, dateYear } from "./dates";
import { normalizeTitleForCompare } from "./dedupe";

export type CleanContext = { url?: string; siteName?: string };

/* ------------------------------------------------------------------ */
/* HTML                                                                */
/* ------------------------------------------------------------------ */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", thinsp: " ",
  ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„",
  laquo: "«", raquo: "»", lsaquo: "‹", rsaquo: "›", middot: "·", bull: "•", copy: "©", reg: "®", trade: "™",
  deg: "°", plusmn: "±", times: "×", divide: "÷", minus: "−", micro: "µ", para: "¶", sect: "§", dagger: "†",
  Dagger: "‡", prime: "′", Prime: "″", euro: "€", pound: "£", yen: "¥", cent: "¢", iexcl: "¡", iquest: "¿",
  frac12: "½", frac14: "¼", frac34: "¾", sup1: "¹", sup2: "²", sup3: "³", ordf: "ª", ordm: "º", shy: "",
  zwj: "", zwnj: "", lrm: "", rlm: "", alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", kappa: "κ",
  lambda: "λ", mu: "μ", pi: "π", sigma: "σ", tau: "τ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω", Delta: "Δ",
  Omega: "Ω", Sigma: "Σ", le: "≤", ge: "≥", ne: "≠", asymp: "≈", infin: "∞", larr: "←", rarr: "→", harr: "↔",
  szlig: "ß", aelig: "æ", AElig: "Æ", oslash: "ø", Oslash: "Ø", aring: "å", Aring: "Å", ccedil: "ç", Ccedil: "Ç",
  ntilde: "ñ", Ntilde: "Ñ", eth: "ð", thorn: "þ", oelig: "œ", OElig: "Œ",
};
const ACCENTS: Record<string, string> = { acute: "́", grave: "̀", circ: "̂", uml: "̈", tilde: "̃", ring: "̊", cedil: "̧", caron: "̌" };

/** Decode HTML entities (named, decimal, hex), including double-encoded ones ("&amp;amp;"). */
export function decodeEntities(s: string): string {
  let out = s;
  for (let i = 0; i < 3 && /&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i.test(out); i++) {
    out = out.replace(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return m;
        if (cp === 160) return " ";
        return String.fromCodePoint(cp);
      }
      if (e in NAMED_ENTITIES) return NAMED_ENTITIES[e];
      const acc = e.match(/^([a-zA-Z])(acute|grave|circ|uml|tilde|ring|cedil|caron)$/);
      if (acc) return (acc[1] + ACCENTS[acc[2]]).normalize("NFC");
      return m;
    });
  }
  return out;
}

/**
 * Keep only CSL's rich-text subset (<i>, <b>, <sup>, <sub>, small-caps span,
 * nocase span). <em>/<strong> and JATS/MathML-ish tags are mapped onto it;
 * everything else is stripped (content kept, <script>/<style> removed).
 */
export function sanitizeHtml(s: string): string {
  if (!/[<>]/.test(s)) return s;
  let out = s
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, " ");
  const stack: string[] = [];
  out = out.replace(/<(\/?)([a-z][\w:.-]*)([^<>]*)>/gi, (_m, close: string, rawTag: string, attrs: string) => {
    const tag = rawTag.toLowerCase().replace(/^(jats|mml|tei|xhtml|html):/, "");
    let mapped: string | undefined;
    if (tag === "i" || tag === "em" || tag === "italic" || tag === "it" || tag === "cite" || tag === "var") mapped = "i";
    else if (tag === "b" || tag === "strong" || tag === "bold") mapped = "b";
    else if (tag === "sup" || tag === "superscript") mapped = "sup";
    else if (tag === "sub" || tag === "subscript" || tag === "inf") mapped = "sub";
    else if (tag === "sc" || tag === "small-caps") mapped = "sc";
    else if (tag === "span") {
      if (close) {
        const top = stack.lastIndexOf("span-keep");
        const any = stack.lastIndexOf("span-drop");
        if (top > any) {
          stack.splice(top, 1);
          return "</span>";
        }
        if (any >= 0) stack.splice(any, 1);
        return "";
      }
      if (/class\s*=\s*["']?[^"'>]*\bnocase\b/i.test(attrs)) {
        stack.push("span-keep");
        return '<span class="nocase">';
      }
      if (/font-variant\s*:\s*small-caps/i.test(attrs)) {
        stack.push("span-keep");
        return '<span style="font-variant:small-caps;">';
      }
      stack.push("span-drop");
      return "";
    }
    if (!mapped) return /^(p|div|li|title|sec|h\d|tr|td|section|article|abstract)$/.test(tag) ? " " : "";
    if (mapped === "sc") return close ? "</span>" : '<span style="font-variant:small-caps;">';
    return close ? `</${mapped}>` : `<${mapped}>`;
  });
  // Drop empty / collapse adjacent identical tags: "<i></i>", "</i><i>".
  out = out.replace(/<(i|b|sup|sub)>\s*<\/\1>/g, " ").replace(/<\/(i|b)>(\s*)<\1>/g, "$2");
  return balanceTags(out);
}

/** Remove unmatched rich-text tags so citeproc never sees broken markup. */
function balanceTags(s: string): string {
  const re = /<(\/?)(i|b|sup|sub|span)(?:\s[^>]*)?>/g;
  const opens: { tag: string; idx: number; len: number }[] = [];
  const drop: { idx: number; len: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (!m[1]) opens.push({ tag: m[2], idx: m.index, len: m[0].length });
    else {
      let j = opens.length - 1;
      while (j >= 0 && opens[j].tag !== m[2]) j--;
      if (j < 0) drop.push({ idx: m.index, len: m[0].length });
      else opens.splice(j, 1);
    }
  }
  const all = [...drop, ...opens].sort((a, b) => b.idx - a.idx);
  let out = s;
  for (const d of all) out = out.slice(0, d.idx) + out.slice(d.idx + d.len);
  return out;
}

function stripAllTags(s: string): string {
  return s.replace(/<[^<>]+>/g, " ");
}

function tidyWhitespace(s: string): string {
  return s
    .replace(/[​-‍﻿­]/g, "")
    .replace(/[\s  -   　]+/g, " ")
    .replace(/\s+([,.;:!?])(?=\s|$)/g, "$1")
    .replace(/(<(?:i|b|sup|sub)>)\s+/g, " $1")
    .replace(/\s+(<\/(?:i|b|sup|sub)>)/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Field cleaners                                                      */
/* ------------------------------------------------------------------ */

const RICH_FIELDS = new Set(["title", "title-short", "container-title", "collection-title", "abstract", "original-title", "event-title", "reviewed-title", "part-title", "volume-title", "note"]);
const PLAIN_ID_FIELDS = new Set(["URL", "DOI", "ISBN", "ISSN", "PMID", "PMCID", "id"]);

function cleanString(key: string, v: string): string {
  if (PLAIN_ID_FIELDS.has(key)) return v.trim();
  let s = decodeEntities(v);
  s = RICH_FIELDS.has(key) ? sanitizeHtml(s) : stripAllTags(s);
  return tidyWhitespace(decodeEntities(s));
}

const SEP = "(?:\\s+[|\\-–—·•»:~/]\\s+|\\s*[|·•»]\\s*|\\s+::\\s+|:\\s+)";
const SITE_SUFFIX_RE = new RegExp(`^(.*\\S)${SEP}([^|–—•»]{1,80})$`);
const SITE_PREFIX_RE = new RegExp(`^([^|–—•»:]{1,80}?)${SEP}(.*\\S)$`);

function compact(s: string): string {
  return normalizeTitleForCompare(s).replace(/\s+/g, "").replace(/^the/, "");
}

function domainLabel(url: string | undefined): { label: string; host: string } | undefined {
  if (!url) return undefined;
  try {
    const host = new URL(/^https?:/i.test(url) ? url : "https://" + url).hostname.toLowerCase().replace(/^(www\d?|m|amp|mobile)\./, "");
    const parts = host.split(".");
    let label = parts[0];
    if (parts.length >= 3 && /^(co|com|org|net|ac|gov|edu)$/.test(parts[parts.length - 2])) label = parts[parts.length - 3];
    else if (parts.length >= 2) label = parts[parts.length - 2];
    return { label, host };
  } catch {
    return undefined;
  }
}

/** Does a title segment name the site (by known name or by domain)? */
function isSiteSegment(seg: string, names: string[], dom?: { label: string; host: string }): boolean {
  const c = compact(seg);
  if (!c) return false;
  for (const n of names) {
    const cn = compact(n);
    if (!cn) continue;
    if (c === cn) return true;
    // "BBC News" vs site name "BBC"; "The New York Times" vs "New York Times"
    if (cn.length >= 3 && (c === cn + "news" || c === cn + "com" || cn === c + "news" || cn === c + "online")) return true;
  }
  if (dom) {
    const label = dom.label.replace(/[^a-z0-9]/g, "");
    const host = dom.host.replace(/[^a-z0-9]/g, "");
    if (c === label || c === host || c === host.replace(/^www/, "")) return true;
    const words = seg.trim().split(/\s+/);
    if (words.length <= 4 && label.length >= 3 && c.startsWith(label) && c.length <= label.length + 8) return true;
    // Initials: "nyt" ← "New York Times"
    const initials = normalizeTitleForCompare(seg).split(" ").filter((w) => w !== "the").map((w) => w[0]).join("");
    if (words.length >= 2 && words.length <= 5 && initials.length >= 2 && (label === initials || label.startsWith(initials) && label.length <= initials.length + 5 && /^(nyt|wsj|ft|bbc)/.test(label))) return true;
  }
  return false;
}

/** Remove " | Site", " - Site News", "Site: " affixes from a page title. */
export function stripSiteName(title: string, names: string[], url?: string): string {
  const dom = domainLabel(url);
  const known = names.filter(Boolean);
  if (!known.length && !dom) return title;
  let t = title.trim();
  for (let pass = 0; pass < 3; pass++) {
    const before = t;
    // suffix
    const sfx = t.match(SITE_SUFFIX_RE);
    if (sfx && sfx[1].trim().length >= 3 && isSiteSegment(sfx[2], known, dom)) {
      const isColon = /^\s*:/.test(t.slice(sfx[1].length));
      if (!isColon || known.some((n) => compact(n) === compact(sfx[2]))) t = sfx[1].trim();
    }
    // prefix
    const pfx = t.match(SITE_PREFIX_RE);
    if (t === before && pfx && pfx[2].trim().length >= 3 && isSiteSegment(pfx[1], known, dom)) t = pfx[2].trim();
    if (t === before) break;
  }
  return t.replace(/\s*[|\-–—:·•]\s*$/, "").trim() || title.trim();
}

const KEEP_PERIOD = /(?:\b(?:inc|ltd|co|corp|jr|sr|st|no|vol|ed|eds|al|etc|dept|univ|assn|bros|esq|ph\.d|m\.d|vs|approx)\.|\b(?:[A-Za-z]\.){2,}|\.\.\.|…)$/i;

/** Drop a trailing sentence period from a title (but keep "Inc.", "U.S.", "…", "?", "!"). */
export function stripTrailingPeriod(s: string): string {
  const t = s.trim();
  const plain = t.replace(/(<\/[a-z]+>)+$/i, "");
  if (!plain.endsWith(".") || KEEP_PERIOD.test(plain)) return t;
  return plain.slice(0, -1).trimEnd() + t.slice(plain.length);
}

export function cleanPage(v: string): string {
  let s = v
    .replace(/^\s*(?:pages?|pgs?\.?|seiten?|pp?\.?|s\.)(?=[\s\d.]|$)\s*/i, "")
    .replace(/\s*[-–—‐‑−]+\s*/g, "-")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\.$/, "")
    .trim();
  // "1234-1234" (same start and end) → "1234"
  const m = s.match(/^(\w+)-(\w+)$/);
  if (m && m[1] === m[2]) s = m[1];
  return s;
}

function cleanNumberish(v: string, kind: "volume" | "issue" | "number"): string {
  const prefixes =
    kind === "volume"
      ? /^\s*(?:vol(?:ume)?s?\.?|v\.|bd\.?|band|tome?|t\.)\s*/i
      : /^\s*(?:no\.?|nos\.?|nr\.?|num(?:ber)?\.?|issue|iss\.?|n\.|#|heft)\s*/i;
  return v.replace(prefixes, "").replace(/\s*[-–—]\s*/g, "-").replace(/\.$/, "").trim();
}

const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, twentieth: 20,
};

/** "2nd ed." → "2", "Second edition" → "2"; descriptive editions ("Revised", "2nd rev. ed.") kept. */
export function cleanEdition(v: string | number): string | number {
  if (typeof v === "number") return v;
  const s = v.trim().replace(/\s+/g, " ");
  const m = s.match(/^(\d+)(?:st|nd|rd|th|e|\.)?\s*(?:ed(?:ition|n)?\.?|aufl(?:age)?\.?|éd(?:ition)?\.?)?$/i);
  if (m) return m[1];
  const w = s.match(/^([a-z]+)\s*(?:ed(?:ition|n)?\.?)?$/i);
  if (w && ORDINAL_WORDS[w[1].toLowerCase()]) return String(ORDINAL_WORDS[w[1].toLowerCase()]);
  return s;
}

function cleanIsbnField(v: string): string {
  const parts = v.split(/[,;/]|\s+(?=(?:isbn)?[\s:]*\d)/i).map((x) => x.trim()).filter(Boolean);
  const valid = parts.filter(validIsbn).map(normalizeIsbn);
  if (valid.length) return Array.from(new Set(valid)).join(" ");
  if (validIsbn(v)) return normalizeIsbn(v);
  return normalizeIsbn(v) || v.trim();
}

function cleanIssnField(v: string): string {
  const parts = v.match(/\d{4}[-‐–\s]?\d{3}[\dxX]/g) ?? [];
  const fmt = parts.map((p) => p.replace(/[^0-9xX]/g, "").toUpperCase()).map((d) => d.slice(0, 4) + "-" + d.slice(4));
  const ok = fmt.filter(validIssn);
  return ok.length ? Array.from(new Set(ok)).join(" ") : v.trim();
}

/** CSL fields that hold name lists. */
export const NAME_FIELDS = [
  "author", "editor", "translator", "director", "container-author", "collection-editor", "composer", "interviewer",
  "recipient", "reviewed-author", "performer", "producer", "illustrator", "editorial-director", "original-author",
  "chair", "compiler", "contributor", "curator", "executive-producer", "guest", "host", "narrator", "organizer",
  "script-writer", "series-creator",
];
const NAME_FIELD_SET: ReadonlySet<string> = new Set(NAME_FIELDS);
const DATE_FIELDS: ReadonlySet<string> = new Set(["issued", "accessed", "original-date", "event-date", "submitted", "available-date"]);

function cleanName(n: CslName): CslName | undefined {
  if (!n || typeof n !== "object") return undefined;
  const out: CslName = {};
  for (const [k, v] of Object.entries(n)) {
    if (typeof v !== "string") {
      if (v !== undefined && v !== null && v !== "") (out as Record<string, unknown>)[k] = v;
      continue;
    }
    let s = tidyWhitespace(stripAllTags(decodeEntities(v)));
    if (!s) continue;
    if (k === "family" || k === "given" || k === "suffix") s = fixNameCase(s);
    if (k === "literal" && !isOrganization(s)) s = fixNameCase(s);
    else if (k === "literal" && isShouting(s) && s.split(" ").length > 1) s = fixShouting(s);
    (out as Record<string, unknown>)[k] = s;
  }
  if (!out.family && !out.given && !out.literal) return undefined;
  if (!out.family && out.given && !out.literal) return { literal: out.given };
  return out;
}

function cleanDate(v: unknown): CslDate | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v === "string" || typeof v === "number") return parseDate(String(v));
  if (typeof v !== "object") return undefined;
  const d = { ...(v as CslDate) };
  const dp = d["date-parts"];
  if (Array.isArray(dp) && dp.length && Array.isArray(dp[0]) && dp[0].length && dp[0][0] !== "" && dp[0][0] !== null) {
    const parts = dp
      .filter((p) => Array.isArray(p) && p.length)
      .map((p) => {
        const nums = p.map((x) => Number(x)).filter((x, i) => Number.isFinite(x) && (i === 0 || x > 0));
        const [y, m, day] = nums;
        if (y === undefined) return undefined;
        const out: number[] = [y];
        if (m !== undefined && m >= 1 && m <= 12) {
          out.push(m);
          const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
          if (day !== undefined && day >= 1 && day <= dim) out.push(day);
        } else if (m !== undefined && m >= 13 && m <= 24 && d.season === undefined) {
          d.season = ((m - 13) % 4) + 1; // CSL 0.8 season months 13–16 / 21–24
        }
        return out;
      })
      .filter((p): p is number[] => !!p);
    if (parts.length) d["date-parts"] = parts.slice(0, 2);
    else delete d["date-parts"];
  } else {
    delete d["date-parts"];
  }
  if (!d["date-parts"]) {
    const src = d.raw ?? d.literal;
    if (src) {
      const p = parseDate(src);
      if (p?.["date-parts"]) return { ...p, ...(d.circa ? { circa: d.circa } : {}) };
      if (d.literal) return { literal: tidyWhitespace(d.literal) };
      return undefined;
    }
    return undefined;
  }
  delete d.raw;
  for (const k of Object.keys(d) as (keyof CslDate)[]) if (d[k] === undefined || d[k] === "") delete d[k];
  return d;
}

const WEB_TYPES = new Set(["webpage", "post", "post-weblog", "article-newspaper", "article-magazine", "article"]);

function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "number") return !Number.isFinite(v);
  if (typeof v === "object") return Object.keys(v as object).length === 0;
  return false;
}

/* ------------------------------------------------------------------ */
/* cleanItem                                                           */
/* ------------------------------------------------------------------ */

/**
 * Return a cleaned copy of `item`: whitespace, entities, HTML, site-name affixes,
 * ALL-CAPS titles, identifiers, pages/volume/issue/edition, duplicate names,
 * empty fields. Never mutates the input.
 */
export function cleanItem(item: CslItem, ctx: CleanContext = {}): CslItem {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(item)) {
    if (NAME_FIELD_SET.has(k) && Array.isArray(v)) {
      const names = (v as CslName[]).map(cleanName).filter((n): n is CslName => !!n);
      out[k] = dedupeNames(names);
    } else if (DATE_FIELDS.has(k)) {
      out[k] = cleanDate(v);
    } else if (typeof v === "string") {
      out[k] = cleanString(k, v);
    } else {
      out[k] = v;
    }
  }
  const it = out as CslItem;

  // Identifiers
  if (typeof it.DOI === "string") it.DOI = normalizeDoi(it.DOI) ?? it.DOI.trim();
  if (typeof it.ISBN === "string") it.ISBN = cleanIsbnField(it.ISBN);
  if (typeof it.ISSN === "string") it.ISSN = cleanIssnField(it.ISSN);
  if (typeof it.URL === "string") it.URL = normalizeUrl(it.URL);
  if (it.PMID !== undefined) it.PMID = String(it.PMID).replace(/^\s*pmid\s*:?\s*/i, "").replace(/\D/g, "");
  if (it.PMCID !== undefined) {
    const d = String(it.PMCID).replace(/\D/g, "");
    it.PMCID = d ? "PMC" + d : "";
  }

  // Numbers
  if (typeof it.page === "string") it.page = cleanPage(it.page);
  if (typeof it.volume === "string") it.volume = cleanNumberish(it.volume, "volume");
  if (typeof it.issue === "string") it.issue = cleanNumberish(it.issue, "issue");
  if (typeof it.number === "string" && it.type !== "report" && it.type !== "patent" && it.type !== "bill") it.number = cleanNumberish(it.number, "number");
  if (typeof it["number-of-pages"] === "string") it["number-of-pages"] = (it["number-of-pages"] as string).replace(/\s*(?:pp?\.?|pages?)\s*$/i, "").replace(/^\s*(?:pp?\.?|pages?)\s*/i, "").trim();
  if (it.edition !== undefined && it.edition !== null) it.edition = cleanEdition(it.edition as string | number);

  // Titles
  const siteNames = [ctx.siteName, WEB_TYPES.has(it.type) ? it["container-title"] : undefined, WEB_TYPES.has(it.type) ? it.publisher : undefined].filter(
    (x): x is string => typeof x === "string" && !!x.trim(),
  );
  if (typeof it.title === "string" && it.title) {
    let t = it.title;
    if (siteNames.length || ctx.url || (WEB_TYPES.has(it.type) && it.URL)) t = stripSiteName(t, siteNames, ctx.url ?? it.URL);
    t = fixShouting(t);
    t = stripTrailingPeriod(t);
    it.title = t;
  }
  for (const k of ["container-title", "collection-title", "title-short", "event-title", "publisher"] as const) {
    const v = it[k];
    if (typeof v === "string" && v) it[k] = k === "publisher" ? fixShouting(v) : stripTrailingPeriod(fixShouting(v));
  }
  if (typeof it.abstract === "string") it.abstract = it.abstract.replace(/^(?:abstract|summary)\s*[:.]?\s+(?=\S)/i, "");

  // Author that is really the website / outlet name.
  if (Array.isArray(it.author) && it.author.length && WEB_TYPES.has(it.type)) {
    const names = [...siteNames, it["container-title"], it.publisher].filter((x): x is string => typeof x === "string" && !!x);
    const dom = domainLabel(ctx.url ?? it.URL);
    const isSite = (n: CslName) => {
      const s = n.literal ?? (!n.given ? n.family : undefined);
      return !!s && isSiteSegment(s, names, dom);
    };
    const people = it.author.filter((n) => !isSite(n));
    if (people.length && people.length < it.author.length) it.author = people;
    else if (!people.length) it.author = it.author.filter(isSite).slice(0, 1).map((n) => ({ literal: n.literal ?? n.family! }));
  }

  for (const k of Object.keys(it)) if (isEmpty(it[k]) && k !== "id" && k !== "type") delete it[k];
  return it;
}

/* ------------------------------------------------------------------ */
/* Warnings                                                            */
/* ------------------------------------------------------------------ */

export type FieldWarning = {
  field: string;
  message: string;
  /** "missing": a field the major styles need; "suspicious": a value that looks wrong. */
  kind?: "missing" | "suspicious";
};

const has = (item: CslItem, k: string): boolean => !isEmpty(item[k]);
const hasNames = (item: CslItem, k: string): boolean => Array.isArray(item[k]) && (item[k] as CslName[]).length > 0;
const hasDate = (item: CslItem, k: string): boolean => {
  const d = item[k] as CslDate | undefined;
  return !!d && (dateYear(d) !== undefined || !!d.literal);
};

type Rule = { field: string; message: string; test: (i: CslItem) => boolean };

const R = {
  title: { field: "title", message: "No title", test: (i: CslItem) => has(i, "title") },
  author: { field: "author", message: "No author", test: (i: CslItem) => hasNames(i, "author") },
  authorOrEditor: { field: "author", message: "No author or editor", test: (i: CslItem) => hasNames(i, "author") || hasNames(i, "editor") },
  issued: { field: "issued", message: "No publication date", test: (i: CslItem) => hasDate(i, "issued") },
  publisher: { field: "publisher", message: "No publisher", test: (i: CslItem) => has(i, "publisher") },
  doiOrUrl: { field: "DOI", message: "No DOI or URL", test: (i: CslItem) => has(i, "DOI") || has(i, "URL") },
  url: { field: "URL", message: "No URL", test: (i: CslItem) => has(i, "URL") },
};
const container = (message: string): Rule => ({ field: "container-title", message, test: (i) => has(i, "container-title") });

const TYPE_RULES: Partial<Record<string, Rule[]>> = {
  "article-journal": [
    R.title, R.author, container("No journal name"), R.issued,
    { field: "volume", message: "No volume", test: (i) => has(i, "volume") },
    { field: "page", message: "No page range or article number", test: (i) => has(i, "page") || has(i, "number") },
    R.doiOrUrl,
  ],
  "article-magazine": [R.title, R.author, container("No magazine name"), R.issued],
  "article-newspaper": [
    R.title, R.author, container("No newspaper name"), R.issued,
    { field: "issued", message: "Publication date should include the day", test: (i) => !hasDate(i, "issued") || ((i.issued?.["date-parts"]?.[0]?.length ?? 0) >= 3) },
  ],
  article: [R.title, R.author, R.issued, R.doiOrUrl],
  book: [R.title, R.authorOrEditor, R.publisher, R.issued],
  chapter: [
    R.title, R.author, container("No book title"),
    { field: "editor", message: "No book editor", test: (i) => hasNames(i, "editor") || hasNames(i, "container-author") },
    { field: "page", message: "No page range", test: (i) => has(i, "page") },
    R.publisher, R.issued,
  ],
  "entry-encyclopedia": [R.title, container("No encyclopedia name"), { field: "issued", message: "No publication or access date", test: (i) => hasDate(i, "issued") || hasDate(i, "accessed") }, { field: "publisher", message: "No publisher or URL", test: (i) => has(i, "publisher") || has(i, "URL") }],
  "entry-dictionary": [R.title, container("No dictionary name"), { field: "issued", message: "No publication or access date", test: (i) => hasDate(i, "issued") || hasDate(i, "accessed") }, { field: "publisher", message: "No publisher or URL", test: (i) => has(i, "publisher") || has(i, "URL") }],
  "paper-conference": [R.title, R.author, { field: "container-title", message: "No conference or proceedings name", test: (i) => has(i, "container-title") || has(i, "event-title") }, R.issued],
  webpage: [
    R.title, R.url, container("No website name"),
    { field: "issued", message: "No publication or access date", test: (i) => hasDate(i, "issued") || hasDate(i, "accessed") },
  ],
  post: [R.title, R.author, R.url, container("No platform name"), R.issued],
  "post-weblog": [R.title, R.author, R.url, container("No blog name"), R.issued],
  thesis: [
    R.title, R.author, R.issued,
    { field: "publisher", message: "No university", test: (i) => has(i, "publisher") },
    { field: "genre", message: "No thesis type (e.g. Doctoral dissertation)", test: (i) => has(i, "genre") },
  ],
  report: [R.title, R.authorOrEditor, { field: "publisher", message: "No publisher or agency", test: (i) => has(i, "publisher") || hasNames(i, "author") }, R.issued],
  motion_picture: [
    R.title,
    { field: "director", message: "No director", test: (i) => hasNames(i, "director") || hasNames(i, "author") },
    R.issued,
    { field: "publisher", message: "No production company or platform", test: (i) => has(i, "publisher") || has(i, "container-title") },
  ],
  broadcast: [R.title, container("No series or program name"), R.issued],
  song: [R.title, { field: "author", message: "No artist or composer", test: (i) => hasNames(i, "author") || hasNames(i, "composer") || hasNames(i, "performer") }, R.issued],
  dataset: [R.title, R.author, { field: "publisher", message: "No repository or publisher", test: (i) => has(i, "publisher") || has(i, "container-title") }, R.issued, R.doiOrUrl],
  software: [R.title, { field: "author", message: "No author or developer", test: (i) => hasNames(i, "author") || has(i, "publisher") }, { field: "version", message: "No version", test: (i) => has(i, "version") }, R.issued],
  patent: [R.title, R.author, { field: "number", message: "No patent number", test: (i) => has(i, "number") }, R.issued],
  legal_case: [R.title, { field: "authority", message: "No court", test: (i) => has(i, "authority") }, R.issued],
  legislation: [R.title, R.issued],
  speech: [R.title, R.author, R.issued],
  interview: [R.title, R.author, R.issued],
  personal_communication: [R.author, R.issued],
  manuscript: [R.title, R.author, R.issued],
  graphic: [R.title, R.author, R.issued],
  map: [R.title, R.issued, R.publisher],
  standard: [R.title, { field: "number", message: "No standard number", test: (i) => has(i, "number") }, R.publisher, R.issued],
  "review-book": [R.title, R.author, container("No journal or site name"), R.issued],
  review: [R.title, R.author, container("No journal or site name"), R.issued],
};
const DEFAULT_RULES = [R.title, R.author, R.issued];

/** Missing and suspicious fields for an item, as short human-readable messages. */
export function itemWarnings(item: CslItem): FieldWarning[] {
  const out: FieldWarning[] = [];
  const rules = TYPE_RULES[item.type] ?? DEFAULT_RULES;
  for (const r of rules) if (!r.test(item)) out.push({ field: r.field, message: r.message, kind: "missing" });

  const sus = (field: string, message: string) => out.push({ field, message, kind: "suspicious" });
  const title = typeof item.title === "string" ? item.title.trim() : "";
  const now = new Date().getFullYear();

  if (title) {
    if (/^(https?:\/\/|www\.)\S+$/i.test(title) || /^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*$/i.test(title)) sus("title", "Title looks like a web address");
    else if (typeof item["container-title"] === "string" && compact(title) === compact(item["container-title"]) && item.type !== "book") sus("title", "Title is the same as the site name");
    if (isShouting(title)) sus("title", "Title is in all caps");
    if (/^(untitled|home|homepage|index|page not found|404|access denied|just a moment\.*|attention required!?.*|log ?in|sign ?in|error)$/i.test(title)) sus("title", "Title looks like a placeholder or error page");
  }
  const y = dateYear(item.issued);
  if (y !== undefined) {
    if (y > now + 1) sus("issued", "Publication date is in the future");
    else if (y < 1000 && item.type !== "classic") sus("issued", "Publication year looks wrong");
  }
  const acc = dateYear(item.accessed);
  if (acc !== undefined && y !== undefined && acc < y) sus("accessed", "Access date is before the publication date");

  for (const k of NAME_FIELDS) {
    const names = item[k];
    if (!Array.isArray(names)) continue;
    if ((names as CslName[]).some((n) => /\d/.test([n.family, n.given, n.literal].filter(Boolean).join(" ")) && !(n.literal && isOrganization(n.literal)))) {
      sus(k, k === "author" ? "Author name contains numbers" : "A name contains numbers");
    }
    if ((names as CslName[]).some((n) => /@|https?:|www\./i.test([n.family, n.given, n.literal].join(" ")))) sus(k, "A name looks like an email or web address");
  }

  if (typeof item.page === "string") {
    const m = item.page.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (m && Number(m[2]) < Number(m[1]) && m[2].length >= m[1].length) sus("page", "Page range looks reversed");
  }
  if (typeof item.DOI === "string" && item.DOI && !/^10\.\d{4,9}\/\S+$/i.test(item.DOI)) sus("DOI", "DOI looks invalid");
  if (typeof item.ISBN === "string" && item.ISBN && !item.ISBN.split(/\s+/).some(validIsbn)) sus("ISBN", "ISBN checksum doesn't match");
  if (typeof item.URL === "string" && item.URL) {
    try {
      const u = new URL(item.URL);
      if (!/^https?:$/.test(u.protocol)) sus("URL", "URL looks invalid");
    } catch {
      sus("URL", "URL looks invalid");
    }
  }
  return out;
}
