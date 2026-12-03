/**
 * Post-processing shared by every importer: makes arbitrary "CSL-ish" objects
 * valid CSL-JSON (valid type, date-parts dates, split names, fresh unique ids,
 * no internal/empty fields) and runs them through cleanItem.
 */
import type { CslDate, CslItem, CslName, CslType } from "../types";
import { cleanItem } from "../text/clean";
import { parseNames } from "../text/names";

export const CSL_TYPES: ReadonlySet<string> = new Set<CslType>([
  "article", "article-journal", "article-magazine", "article-newspaper", "bill", "book", "broadcast",
  "chapter", "classic", "collection", "dataset", "document", "entry", "entry-dictionary",
  "entry-encyclopedia", "event", "figure", "graphic", "hearing", "interview", "legal_case",
  "legislation", "manuscript", "map", "motion_picture", "musical_score", "pamphlet",
  "paper-conference", "patent", "performance", "periodical", "personal_communication", "post",
  "post-weblog", "regulation", "report", "review", "review-book", "software", "song", "speech",
  "standard", "thesis", "treaty", "webpage",
]);

/** Non-CSL type names seen in the wild (Crossref, Zotero, Mendeley, citation-js, CSL 0.8) → CSL. */
const TYPE_ALIASES: Record<string, CslType> = {
  "journal-article": "article-journal", journalarticle: "article-journal", "journal article": "article-journal",
  journal: "article-journal", "article-journal-article": "article-journal",
  "proceedings-article": "paper-conference", "conference-paper": "paper-conference", conferencepaper: "paper-conference",
  "book-chapter": "chapter", "book-section": "chapter", booksection: "chapter", "book-part": "chapter", "book-track": "chapter",
  monograph: "book", "edited-book": "book", "reference-book": "book", "book-set": "book", "book-series": "book",
  "reference-entry": "entry-encyclopedia", encyclopediaarticle: "entry-encyclopedia", dictionaryentry: "entry-dictionary",
  dissertation: "thesis", "posted-content": "article", preprint: "article",
  web: "webpage", website: "webpage", "web-page": "webpage", blog: "post-weblog", blogpost: "post-weblog",
  "blog-post": "post-weblog", forumpost: "post", newspaper: "article-newspaper", newspaperarticle: "article-newspaper",
  magazine: "article-magazine", magazinearticle: "article-magazine", "peer-review": "review",
  "proceedings": "book", "proceedings-series": "book", "report-series": "report", "report-component": "report",
  "standard-series": "standard", "journal-issue": "periodical", "journal-volume": "periodical", component: "document",
  computerprogram: "software", "computer-program": "software", film: "motion_picture", videorecording: "motion_picture",
  "video-recording": "motion_picture", audiorecording: "song", podcast: "song", "radio-broadcast": "broadcast",
  "tv-broadcast": "broadcast", tvbroadcast: "broadcast", radiobroadcast: "broadcast", presentation: "speech",
  letter: "personal_communication", email: "personal_communication", case: "legal_case", statute: "legislation",
  artwork: "graphic", image: "graphic", other: "document", misc: "document", generic: "document", grant: "document",
  database: "dataset", data: "dataset", instantmessage: "personal_communication",
};

export function normalizeType(t: unknown, fallback: CslType = "document"): CslType {
  if (typeof t !== "string") return fallback;
  const raw = t.trim();
  if (CSL_TYPES.has(raw)) return raw as CslType;
  const low = raw.toLowerCase().replace(/_/g, "-");
  if (CSL_TYPES.has(low)) return low as CslType;
  if (low === "legal-case") return "legal_case";
  if (low === "motion-picture") return "motion_picture";
  if (low === "personal-communication") return "personal_communication";
  return TYPE_ALIASES[low] ?? TYPE_ALIASES[low.replace(/[-\s]/g, "")] ?? fallback;
}

let counter = 0;
/** A fresh unique id (not derived from the source, so re-importing never collides). */
export function newId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  counter = (counter + 1) % 1e6;
  return `${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
  // German/French/Spanish common forms
  januar: 1, janvier: 1, enero: 1, februar: 2, février: 2, fevrier: 2, febrero: 2, märz: 3, mars: 3, marzo: 3,
  avril: 4, abril: 4, mai: 5, mayo: 5, juni: 6, juin: 6, junio: 6, juli: 7, juillet: 7, julio: 7,
  août: 8, aout: 8, agosto: 8, septembre: 9, septiembre: 9, oktober: 10, octobre: 10, octubre: 10,
  novembre: 11, noviembre: 11, dezember: 12, décembre: 12, decembre: 12, diciembre: 12,
};
const SEASONS: Record<string, number> = { spring: 1, summer: 2, autumn: 3, fall: 3, winter: 4 };

export function monthNumber(s: string | number | undefined): number | undefined {
  if (s === undefined || s === null) return undefined;
  const t = String(s).trim().toLowerCase().replace(/\.$/, "");
  if (/^\d{1,2}$/.test(t)) { const n = +t; return n >= 1 && n <= 12 ? n : n >= 21 && n <= 24 ? n : undefined; }
  return MONTHS[t] ?? MONTHS[t.slice(0, 3)];
}

/**
 * Parse the date formats bibliographic files use: ISO/EDTF ("2021-04-05", "2021-04",
 * "2020/2021", "2021-04-05/2021-04-07", "2021~", "2021?"), RIS ("2020/03/04/", "2020///Spring"),
 * MEDLINE ("2020 Mar 4", "2020 Mar-Apr", "2020 Spring"), and free text ("March 3, 2021", "3 Mar 2021").
 */
export function parseDateString(raw: string | undefined | null): CslDate | undefined {
  if (raw === undefined || raw === null) return undefined;
  let s = String(raw).trim();
  if (!s) return undefined;
  let circa = false;
  if (/[~?%]$/.test(s)) { circa = true; s = s.replace(/[~?%]+$/, ""); }
  if (/^(c\.|ca\.|circa)\s*/i.test(s)) { circa = true; s = s.replace(/^(c\.|ca\.|circa)\s*/i, ""); }
  const done = (d: CslDate): CslDate => (circa ? { ...d, circa: true } : d);

  // ISO / EDTF (with optional time) and ranges
  const iso = /^(-?\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?:T[\d:.]+(?:Z|[+-]\d\d:?\d\d)?)?$/;
  const range = s.split(/\s*\/\s*|\s+--?\s+/);
  if (range.length === 2 && range.every((r) => iso.test(r) || r === "..")) {
    const parts = range.filter((r) => r !== "..").map((r) => isoParts(r.match(iso)!));
    if (parts.length) return done({ "date-parts": parts });
  }
  const m = s.match(iso);
  if (m) return done({ "date-parts": [isoParts(m)] });

  // RIS: YYYY/MM/DD/other
  const ris = s.match(/^(\d{4})\/(\d{0,2})\/(\d{0,2})\/?(.*)$/);
  if (ris) {
    const parts: number[] = [+ris[1]];
    if (ris[2]) { parts.push(+ris[2]); if (ris[3]) parts.push(+ris[3]); }
    const d: CslDate = { "date-parts": [parts.filter((x, i) => i === 0 || (x > 0))] };
    const other = ris[4]?.trim();
    if (parts.length === 1 && other) {
      const season = SEASONS[other.toLowerCase()];
      if (season) d.season = season;
      else { const sub = parseDateString(other); if (sub?.["date-parts"]?.[0]?.[0] === +ris[1]) return done(sub); }
    }
    return done(d);
  }

  // Numeric US/European with 4-digit year: 03/04/2020 (assume M/D/Y unless first > 12)
  const num = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (num) {
    let mo = +num[1], da = +num[2];
    if (mo > 12 && da <= 12) [mo, da] = [da, mo];
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) return done({ "date-parts": [[+num[3], mo, da]] });
  }

  // Word-based: tokens of year / month name / day / season
  const cleaned = s.replace(/(\d)(st|nd|rd|th)\b/gi, "$1").replace(/,/g, " ").replace(/\s+/g, " ").trim();
  const tokens = cleaned.split(/[\s.]+/).filter(Boolean);
  // Month ranges "Mar-Apr" or year ranges "2019-2020"
  const yrRange = cleaned.match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
  if (yrRange) return done({ "date-parts": [[+yrRange[1]], [+yrRange[2]]] });
  let year: number | undefined, month: number | undefined, day: number | undefined, season: number | undefined;
  let endMonth: number | undefined;
  let ok = tokens.length > 0;
  for (const tok of tokens) {
    const t = tok.toLowerCase();
    if (/^\d{4}$/.test(t) && year === undefined) { year = +t; continue; }
    const mr = t.match(/^([a-zé]+)[-–/]([a-zé]+)$/);
    if (mr && monthNumber(mr[1]) && monthNumber(mr[2]) && month === undefined) { month = monthNumber(mr[1]); endMonth = monthNumber(mr[2]); continue; }
    if (/^[a-zéäû]+$/.test(t) && month === undefined && MONTHS[t] !== undefined) { month = MONTHS[t]; continue; }
    if (/^[a-z]+$/.test(t) && month === undefined && t.length >= 3 && MONTHS[t.slice(0, 3)] !== undefined && /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.test(t)) { month = MONTHS[t.slice(0, 3)]; continue; }
    if (SEASONS[t] && season === undefined) { season = SEASONS[t]; continue; }
    if (/^\d{1,2}$/.test(t) && day === undefined && +t >= 1 && +t <= 31) { day = +t; continue; }
    const dr = t.match(/^(\d{1,2})[-–](\d{1,2})$/);
    if (dr && day === undefined) { day = +dr[1]; continue; }
    ok = false;
    break;
  }
  if (ok && year !== undefined) {
    if (endMonth && month) return done({ "date-parts": [[year, month], [year, endMonth]] });
    const parts = [year];
    if (month) { parts.push(month); if (day) parts.push(day); }
    const d: CslDate = { "date-parts": [parts] };
    if (season && !month) d.season = season;
    return done(d);
  }
  // Year somewhere at the start, e.g. "2020a" or "2020, in press"
  const lead = s.match(/^(\d{4})[a-z]?\b/);
  if (lead && s.length <= 5) return done({ "date-parts": [[+lead[1]]] });
  return { literal: String(raw).trim() };
}

function isoParts(m: RegExpMatchArray): number[] {
  const parts = [+m[1]];
  if (m[2] && +m[2] > 0) { parts.push(+m[2]); if (m[3] && +m[3] > 0) parts.push(+m[3]); }
  return parts;
}

/** Normalize any date-ish value (string, CSL date with strings, {raw}, {year, month}) to CslDate. */
export function normalizeDate(v: unknown): CslDate | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v === "string" || typeof v === "number") return parseDateString(String(v));
  if (Array.isArray(v)) return normalizeDate({ "date-parts": Array.isArray(v[0]) ? v : [v] });
  if (typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const out: CslDate = {};
  const dp = o["date-parts"] ?? o["dateParts"];
  if (Array.isArray(dp)) {
    const parts: number[][] = [];
    for (const row of dp) {
      if (!Array.isArray(row)) continue;
      const nums: number[] = [];
      for (const x of row) {
        if (x === null || x === undefined || x === "") break;
        const n = typeof x === "number" ? x : /^-?\d+$/.test(String(x).trim()) ? +String(x).trim() : monthNumber(String(x));
        if (n === undefined || !Number.isFinite(n)) break;
        nums.push(n);
      }
      if (nums.length) parts.push(nums.slice(0, 3));
    }
    if (parts.length) out["date-parts"] = parts.slice(0, 2);
  } else if (o.year !== undefined) {
    const y = parseInt(String(o.year), 10);
    if (Number.isFinite(y)) {
      const parts = [y];
      const mo = monthNumber(o.month as string);
      if (mo) { parts.push(mo); const d = parseInt(String(o.day ?? ""), 10); if (d) parts.push(d); }
      out["date-parts"] = [parts];
    }
  }
  if (!out["date-parts"]) {
    const raw = (o.raw ?? o.literal) as string | undefined;
    if (raw) {
      const parsed = parseDateString(raw);
      if (parsed) Object.assign(out, parsed);
    }
  } else if (typeof o.literal === "string" && o.literal) {
    // keep both? date-parts wins
  }
  if (o.season !== undefined && o.season !== "") out.season = o.season as string | number;
  if (o.circa !== undefined && o.circa !== "" && o.circa !== false && o.circa !== 0) out.circa = o.circa as boolean;
  if (!out["date-parts"] && !out.literal && !out.season) return undefined;
  return out;
}

export const NAME_FIELDS = [
  "author", "editor", "translator", "director", "container-author", "collection-editor", "composer",
  "interviewer", "recipient", "reviewed-author", "performer", "producer", "editorial-director", "illustrator",
  "original-author", "chair", "compiler", "contributor", "curator", "executive-producer", "guest", "host",
  "narrator", "organizer", "script-writer", "series-creator",
] as const;

export const DATE_FIELDS = ["issued", "accessed", "original-date", "event-date", "submitted", "available-date"] as const;

function normalizeName(n: unknown): CslName[] {
  if (typeof n === "string") return n.trim() ? parseNames([n]) : [];
  if (!n || typeof n !== "object") return [];
  const o = n as Record<string, unknown>;
  const out: CslName = {};
  for (const k of ["family", "given", "non-dropping-particle", "dropping-particle", "suffix", "literal"] as const) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().replace(/\s+/g, " ");
    else if (typeof v === "number") out[k] = String(v);
  }
  // Mendeley/old Zotero "firstName/lastName"
  if (!out.family && !out.literal) {
    const last = o.lastName ?? o.last ?? o.surname;
    const first = o.firstName ?? o.first ?? o.forename;
    if (typeof last === "string" && last.trim()) { out.family = last.trim(); if (typeof first === "string" && first.trim()) out.given = first.trim(); }
    else if (typeof o.name === "string" && o.name.trim()) out.literal = o.name.trim();
  }
  if (out.literal && (out.family || out.given)) delete out.literal;
  // given-only names are almost always mononyms or organizations
  if (!out.family && !out.literal && out.given) { out.literal = out.given; delete out.given; }
  if (o["parse-names"] !== undefined && o["parse-names"] !== "") (out as Record<string, unknown>)["parse-names"] = o["parse-names"];
  if (o["comma-suffix"]) (out as Record<string, unknown>)["comma-suffix"] = o["comma-suffix"];
  if (o["static-ordering"]) (out as Record<string, unknown>)["static-ordering"] = o["static-ordering"];
  return out.family || out.literal ? [out] : [];
}

export function normalizeNames(v: unknown): CslName[] | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const list = Array.isArray(v) ? v : typeof v === "string" ? parseNames(v) : [v];
  const out = list.flatMap(normalizeName);
  return out.length ? out : undefined;
}

/** Keys that are never part of a stored citation. */
const INTERNAL_KEYS = new Set(["_graph", "_label", "uris", "system_id", "citation-number", "first-reference-note-number", "label", "seeAlso"]);
const KEY_ALIASES: Record<string, string> = {
  journalAbbreviation: "container-title-short", journalAbbrev: "container-title-short",
  "journal-abbreviation": "container-title-short", shortTitle: "title-short", "short-title": "title-short",
  citationKey: "citation-key", "citation-label": "citation-key", event: "event-title",
  containerTitle: "container-title", publisherPlace: "publisher-place", url: "URL", doi: "DOI",
  isbn: "ISBN", issn: "ISSN", pmid: "PMID", pmcid: "PMCID",
};

/** Make any CSL-ish object a valid CslItem with a fresh id. Pass `clean: false` to skip cleanItem. */
export function normalizeItem(input: Record<string, unknown>, opts: { clean?: boolean; fallbackType?: CslType } = {}): CslItem {
  const src: Record<string, unknown> = {};
  for (const [k0, v] of Object.entries(input)) {
    const k = KEY_ALIASES[k0] ?? k0;
    if (k.startsWith("_") || INTERNAL_KEYS.has(k)) continue;
    if (k === "id" || k === "custom") continue;
    if (v === undefined || v === null) continue;
    if (typeof v === "string" && !v.trim()) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (src[k] !== undefined && KEY_ALIASES[k0]) continue; // canonical key wins
    src[k] = v;
  }
  const item: CslItem = { id: newId(), type: normalizeType(src.type, opts.fallbackType) };
  for (const [k, v] of Object.entries(src)) {
    if (k === "type") continue;
    if ((NAME_FIELDS as readonly string[]).includes(k)) {
      const names = normalizeNames(v);
      if (names) item[k] = names;
      continue;
    }
    if ((DATE_FIELDS as readonly string[]).includes(k)) {
      const d = normalizeDate(v);
      if (d) item[k] = d;
      continue;
    }
    if (typeof v === "string") {
      const t = v.replace(/\r\n?/g, "\n").trim();
      item[k] = k === "abstract" || k === "note" ? t : t.replace(/\s*\n\s*/g, " ");
      continue;
    }
    if (typeof v === "number") { item[k] = v; continue; }
    if (k === "keyword" && Array.isArray(v)) { item[k] = v.map(String).join(", "); continue; }
    if (Array.isArray(v) && v.every((x) => typeof x === "string") && /^(ISBN|ISSN|URL|DOI|title|container-title)$/.test(k)) {
      item[k] = v[0];
      continue;
    }
    item[k] = v;
  }
  if (typeof item.DOI === "string") {
    item.DOI = item.DOI.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "").trim();
  }
  // Zotero puts "Publisher: X" style extras in `note`; leave as is — cleanItem may handle it.
  if (opts.clean === false) return item;
  try {
    const cleaned = cleanItem(item);
    return { ...cleaned, id: cleaned.id || item.id, type: normalizeType(cleaned.type, item.type) };
  } catch {
    return item;
  }
}

/** "van den Berg" → { "non-dropping-particle": "van den", family: "Berg" } (lowercase particles only). */
export function splitParticle(n: CslName): CslName {
  if (!n.family || n["non-dropping-particle"]) return n;
  const m = n.family.match(/^((?:(?:van|von|der|den|de|del|della|degli|di|da|das|do|dos|du|la|le|ten|ter|op|zu|zum|zur|af|av|bin|ibn|al|el)\s+)+)(\S.*)$/);
  if (!m) return n;
  return { ...n, "non-dropping-particle": m[1].trim(), family: m[2] };
}
