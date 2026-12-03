/**
 * Style catalogue, search, loading and metadata. Client-usable (no node APIs).
 */
import { BUNDLED_STYLES } from "./bundled";

// ---------------------------------------------------------------- index

/** Compact row of public/csl/index.json. */
export type StyleIndexRow = [id: string, title: string, dependent: 0 | 1, format: CitationFormat, fields: string[]];
export type CitationFormat = "author-date" | "numeric" | "note" | "label" | "author";

export type PopularStyle = {
  id: string;
  /** Short label for the picker ("APA 7th"). */
  label: string;
  /** Full title as in the style ("APA Style 7th edition"). */
  title: string;
  format: CitationFormat;
};

export const POPULAR_STYLES: readonly PopularStyle[] = [
  { id: "apa", label: "APA 7th", title: "APA Style 7th edition", format: "author-date" },
  { id: "modern-language-association", label: "MLA 9th", title: "MLA Handbook 9th edition", format: "author" },
  { id: "chicago-notes-bibliography", label: "Chicago 18th (notes & bibliography)", title: "Chicago Manual of Style 18th edition (notes and bibliography)", format: "note" },
  { id: "chicago-author-date", label: "Chicago 18th (author-date)", title: "Chicago Manual of Style 18th edition (author-date)", format: "author-date" },
  { id: "chicago-shortened-notes-bibliography", label: "Chicago 18th (shortened notes)", title: "Chicago Manual of Style 18th edition (shortened notes and bibliography)", format: "note" },
  { id: "turabian-notes-bibliography", label: "Turabian 9th (notes & bibliography)", title: "Turabian 9th edition (notes and bibliography)", format: "note" },
  { id: "turabian-author-date", label: "Turabian 9th (author-date)", title: "Turabian 9th edition (author-date)", format: "author-date" },
  { id: "harvard-cite-them-right", label: "Harvard (Cite Them Right)", title: "Cite Them Right 12th edition (Harvard)", format: "author-date" },
  { id: "ieee", label: "IEEE", title: "IEEE Reference Guide", format: "numeric" },
  { id: "american-medical-association", label: "AMA 11th", title: "AMA Manual of Style 11th edition", format: "numeric" },
  { id: "nlm-citation-sequence", label: "Vancouver (NLM)", title: "NLM/Vancouver: Citing Medicine 2nd edition", format: "numeric" },
  { id: "american-chemical-society", label: "ACS", title: "ACS Guide", format: "numeric" },
  { id: "american-sociological-association", label: "ASA", title: "ASA Style Guide 6th/7th edition", format: "author-date" },
  { id: "american-political-science-association", label: "APSA", title: "APSA Style Manual", format: "author-date" },
  { id: "cse-name-year", label: "CSE 9th (name-year)", title: "CSE Manual 9th edition (name-year)", format: "author-date" },
  { id: "cse-citation-sequence", label: "CSE 9th (citation-sequence)", title: "CSE Manual 9th edition (citation-sequence)", format: "numeric" },
  { id: "cse-citation-name", label: "CSE 9th (citation-name)", title: "CSE Manual 9th edition (citation-name)", format: "numeric" },
  { id: "apa-6th-edition", label: "APA 6th", title: "APA Style 6th edition", format: "author-date" },
  { id: "modern-language-association-8th-edition", label: "MLA 8th", title: "MLA Handbook 8th edition", format: "author" },
  { id: "nature", label: "Nature", title: "Nature", format: "numeric" },
  { id: "science", label: "Science", title: "Science", format: "numeric" },
  { id: "cell", label: "Cell", title: "Cell", format: "numeric" },
  { id: "elsevier-harvard", label: "Elsevier Harvard", title: "Elsevier (author-date/Harvard, with titles)", format: "author-date" },
  { id: "springer-basic-author-date", label: "Springer (author-date)", title: "Springer - Basic (author-date)", format: "author-date" },
  { id: "springer-basic-brackets", label: "Springer (numeric)", title: "Springer - Basic (numeric, brackets)", format: "numeric" },
  { id: "oscola", label: "OSCOLA", title: "OSCOLA 4th edition", format: "note" },
  { id: "bluebook-law-review", label: "Bluebook", title: "Bluebook Law Review", format: "note" },
];

/** Bare acronyms / common names → canonical style id (shown first). */
const ALIASES: Record<string, string> = {
  apa: "apa",
  mla: "modern-language-association",
  ama: "american-medical-association",
  ieee: "ieee",
  acs: "american-chemical-society",
  asa: "american-sociological-association",
  apsa: "american-political-science-association",
  cse: "cse-name-year",
  cbe: "cse-name-year",
  nlm: "nlm-citation-sequence",
  vancouver: "nlm-citation-sequence",
  harvard: "harvard-cite-them-right",
  chicago: "chicago-notes-bibliography",
  cmos: "chicago-notes-bibliography",
  turabian: "turabian-notes-bibliography",
  oscola: "oscola",
  bluebook: "bluebook-law-review",
  nature: "nature",
  science: "science",
  cell: "cell",
  elsevier: "elsevier-harvard",
  springer: "springer-basic-author-date",
};

let indexPromise: Promise<StyleIndexRow[]> | null = null;

/** Fetches /csl/index.json once (memoized). */
export function loadStyleIndex(): Promise<StyleIndexRow[]> {
  indexPromise ??= fetch("/csl/index.json")
    .then((r) => {
      if (!r.ok) throw new Error(`Style index: HTTP ${r.status}`);
      return r.json() as Promise<StyleIndexRow[]>;
    })
    .catch((e) => {
      indexPromise = null;
      throw e;
    });
  return indexPromise;
}

// ---------------------------------------------------------------- search

export type StyleSearchResult = {
  id: string;
  title: string;
  dependent: boolean;
  format: CitationFormat;
  /** True for POPULAR_STYLES entries. */
  popular: boolean;
  score: number;
};

const STOP = new Set(["of", "the", "and", "for", "in", "on", "a", "an", "de", "la", "le", "der", "und", "et", "y", "di", "du", "des"]);

function norm(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type Prepared = {
  row: StyleIndexRow;
  title: string;
  tokens: string[];
  idTokens: string[];
  acronym: string;
  popularRank: number;
};

const prepared = new WeakMap<StyleIndexRow[], Prepared[]>();
const POPULAR_RANK = new Map(POPULAR_STYLES.map((s, i) => [s.id, i]));

function prepare(index: StyleIndexRow[]): Prepared[] {
  let p = prepared.get(index);
  if (p) return p;
  p = index.map((row) => {
    const title = norm(row[1]);
    const tokens = title.split(" ").filter(Boolean);
    return {
      row,
      title,
      tokens,
      idTokens: row[0].split("-"),
      acronym: tokens.filter((t) => !STOP.has(t)).map((t) => t[0]).join(""),
      popularRank: POPULAR_RANK.get(row[0]) ?? -1,
    };
  });
  prepared.set(index, p);
  return p;
}

/**
 * Ranked search over the full style index: acronym aliases jump to the
 * canonical style, then token-prefix matches on title and id, popular styles
 * boosted, independent styles slightly preferred over dependents.
 */
export function searchStyles(query: string, index: StyleIndexRow[], limit = 30): StyleSearchResult[] {
  const q = norm(query);
  const rows = prepare(index);
  if (!q) {
    return POPULAR_STYLES.slice(0, limit).map((s, i) => {
      const r = rows.find((x) => x.row[0] === s.id)?.row;
      return { id: s.id, title: r?.[1] ?? s.title, dependent: !!r?.[2], format: r?.[3] ?? s.format, popular: true, score: 1000 - i };
    });
  }
  const qTokens = q.split(" ");
  const compact = q.replace(/ /g, "");
  const alias = ALIASES[compact] ?? (qTokens.length > 1 ? ALIASES[qTokens[0]] : undefined);
  const results: StyleSearchResult[] = [];

  for (const p of rows) {
    const [id, rawTitle, dep, format] = p.row;
    let score = 0;
    let matched = 0;
    let lastPos = -1;
    let ordered = true;
    for (const qt of qTokens) {
      let best = 0;
      let pos = -1;
      for (let i = 0; i < p.tokens.length; i++) {
        const t = p.tokens[i];
        const s = t === qt ? 20 : t.startsWith(qt) ? 10 + Math.min(qt.length, 6) : 0;
        if (s > best) {
          best = s;
          pos = i;
        }
      }
      if (!best) {
        for (const t of p.idTokens) {
          if (t === qt) best = Math.max(best, 15);
          else if (t.startsWith(qt)) best = Math.max(best, 8);
        }
      }
      if (!best && qTokens.length === 1 && qt.length >= 2 && p.acronym === qt) best = 60;
      if (!best && qt.length >= 3 && p.acronym.startsWith(qt) && qTokens.length === 1) best = 12;
      if (!best) break;
      matched++;
      score += best;
      if (pos >= 0) {
        if (pos < lastPos) ordered = false;
        lastPos = pos;
      }
    }
    const phrase = p.title.includes(q);
    if (matched < qTokens.length && !phrase) continue;
    if (phrase) score += 25;
    if (ordered) score += 10;
    if (p.title === q) score += 400;
    else if (p.title.startsWith(q)) score += 120;
    if (id === q.replace(/ /g, "-")) score += 300;
    if (p.popularRank >= 0) score += 200 - p.popularRank * 3;
    if (!dep) score += 6;
    if (alias === id) score += 10000;
    // Prefer shorter, more specific titles.
    score -= Math.min(p.tokens.length, 20) * 0.8;
    results.push({ id, title: rawTitle, dependent: !!dep, format, popular: p.popularRank >= 0, score });
  }
  results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return results.slice(0, limit);
}

// ---------------------------------------------------------------- loading

const styleCache = new Map<string, Promise<string>>();

/** URL a style's XML is served from (bundled static file or the resolver API). */
export function styleUrl(id: string): string {
  return BUNDLED_STYLES.has(id) ? `/csl/styles/${id}.csl` : `/api/style/${encodeURIComponent(id)}`;
}

/** CSL XML for a style id (bundled file or /api/style), memoized. */
export function getStyleXml(id: string): Promise<string> {
  let p = styleCache.get(id);
  if (!p) {
    p = fetch(styleUrl(id))
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? `Unknown citation style "${id}"` : `Couldn't load style "${id}" (HTTP ${r.status})`);
        return r.text();
      })
      .catch((e) => {
        styleCache.delete(id);
        throw e;
      });
    styleCache.set(id, p);
  }
  return p;
}

export type LocalesJson = { "primary-dialects": Record<string, string>; "language-names": Record<string, string[]> };

let localesJsonPromise: Promise<LocalesJson> | null = null;
function loadLocalesJson(): Promise<LocalesJson> {
  localesJsonPromise ??= fetch("/csl/locales.json")
    .then((r) => r.json() as Promise<LocalesJson>)
    .catch((e) => {
      localesJsonPromise = null;
      throw e;
    });
  return localesJsonPromise;
}

/** Map any language tag to an available locale file ("de" → "de-DE", "pt_BR" → "pt-BR", unknown → "en-US"). */
export function resolveLocaleCode(lang: string | undefined | null, locales: LocalesJson): string {
  if (!lang) return "en-US";
  const tag = lang.replace(/_/g, "-");
  const names = locales["language-names"];
  const exact = Object.keys(names).find((k) => k.toLowerCase() === tag.toLowerCase());
  if (exact) return exact;
  const primary = locales["primary-dialects"][tag.split("-")[0].toLowerCase()];
  return primary && names[primary] ? primary : "en-US";
}

const localeCache = new Map<string, Promise<string>>();

/** Locale XML with primary-dialect fallback, then en-US. Memoized. */
export async function getLocaleXml(lang: string): Promise<string> {
  const code = resolveLocaleCode(lang, await loadLocalesJson());
  let p = localeCache.get(code);
  if (!p) {
    p = fetch(`/csl/locales/locales-${code}.xml`)
      .then((r) => {
        if (!r.ok) throw new Error(`Locale ${code}: HTTP ${r.status}`);
        return r.text();
      })
      .catch((e) => {
        localeCache.delete(code);
        if (code !== "en-US") return getLocaleXml("en-US");
        throw e;
      });
    localeCache.set(code, p);
  }
  return p;
}

// ---------------------------------------------------------------- style info

export type TitleCasing = "sentence" | "title" | "as-is";

export type StyleInfo = {
  /** Style id (last segment of <info><id>), "" if missing. */
  id: string;
  title: string;
  class: "in-text" | "note";
  format: CitationFormat;
  defaultLocale: string | null;
  hasBibliography: boolean;
  bibliography: {
    hangingIndent: boolean;
    lineSpacing: number;
    entrySpacing: number;
    secondFieldAlign: false | "flush" | "margin";
  };
  fields: string[];
  /**
   * How titles should be prepared before rendering:
   * "sentence" → convert title-cased input to sentence case (APA, Vancouver, IEEE…);
   * "title" → leave alone, the style applies text-case="title" itself (MLA, Chicago);
   * "as-is" → render what the source gives.
   */
  titleCasing: TitleCasing;
  /** With titleCasing "sentence": convert every title ("all") or only article-like titles ("articles"; book titles stay title case, e.g. IEEE). */
  sentenceCaseScope: "all" | "articles";
};

/**
 * Title-casing rules for popular styles, from their manuals:
 * - APA 7 §6.17: sentence case for article, book, chapter, report and webpage titles; journal names title case.
 * - MLA 9 §2.90 / CMOS 18 §8.159: title case for all titles (CSL applies it).
 * - IEEE Reference Guide: article/chapter/paper titles sentence case, book titles title case.
 * - AMA 11 §3.9: article titles sentence case; book titles title case (CSL applies title case to books).
 * - NLM Citing Medicine / CSE 9: sentence case for all titles.
 * - Cite Them Right (Harvard): titles capitalise only the first word and proper nouns.
 * - Nature, Science, Cell, Elsevier, Springer: article titles sentence case.
 * - ACS: titles as published; ASA / APSA / Bluebook / Turabian: title case.
 */
const TITLE_CASING: Record<string, [TitleCasing, "all" | "articles"]> = {
  apa: ["sentence", "all"],
  "apa-6th-edition": ["sentence", "all"],
  "modern-language-association": ["title", "all"],
  "modern-language-association-8th-edition": ["title", "all"],
  "chicago-notes-bibliography": ["title", "all"],
  "chicago-author-date": ["title", "all"],
  "chicago-shortened-notes-bibliography": ["title", "all"],
  "turabian-notes-bibliography": ["title", "all"],
  "turabian-author-date": ["title", "all"],
  "harvard-cite-them-right": ["sentence", "all"],
  ieee: ["sentence", "articles"],
  "american-medical-association": ["sentence", "all"],
  "nlm-citation-sequence": ["sentence", "all"],
  "cse-name-year": ["sentence", "all"],
  "cse-citation-sequence": ["sentence", "all"],
  "cse-citation-name": ["sentence", "all"],
  "american-chemical-society": ["as-is", "all"],
  "american-sociological-association": ["title", "all"],
  "american-political-science-association": ["title", "all"],
  nature: ["sentence", "all"],
  science: ["sentence", "all"],
  cell: ["sentence", "all"],
  "elsevier-harvard": ["sentence", "all"],
  "elsevier-vancouver": ["sentence", "all"],
  "springer-basic-author-date": ["sentence", "all"],
  "springer-basic-brackets": ["sentence", "all"],
  oscola: ["as-is", "all"],
  "bluebook-law-review": ["title", "all"],
};

const SCIENCE_FIELDS = new Set([
  "medicine", "biology", "chemistry", "physics", "science", "engineering", "botany", "zoology",
  "geology", "geography", "astronomy", "math", "psychology",
]);

function attr(tag: string, name: string): string | null {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

/** Infer titleCasing from how the style renders `title`. */
function inferTitleCasing(xml: string, format: CitationFormat, fields: string[]): [TitleCasing, "all" | "articles"] {
  const tags = (xml.match(/<text\b[^>]*>/g) ?? []).filter(
    (t) => /variable="title"/.test(t) && !/form="short"/.test(t),
  );
  const titled = tags.filter((t) => /text-case="title"/.test(t)).length;
  const sentence = tags.filter((t) => /text-case="sentence"/.test(t)).length;
  if (sentence > 0 && sentence >= titled) return ["sentence", "all"];
  const sciency = format === "numeric" || fields.some((f) => SCIENCE_FIELDS.has(f));
  if (titled === 0) return sciency ? ["sentence", "articles"] : ["as-is", "all"];
  // Title case applied to every/most titles → the style title-cases itself.
  if (titled / tags.length >= 0.5 && format !== "numeric") return ["title", "all"];
  // Partial (typically books only): style expects sentence-case input for articles.
  return sciency ? ["sentence", "all"] : ["as-is", "all"];
}

function spacing(v: string | null): number {
  if (v === null || v === "") return 1;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 1;
}

/** Parse a CSL style's metadata. Pure string parsing: works in browser and node. */
export function styleInfo(xml: string): StyleInfo {
  const styleTag = /<style\b[^>]*>/.exec(xml)?.[0] ?? "";
  const info = /<info>([\s\S]*?)<\/info>/.exec(xml)?.[1] ?? "";
  const title = decodeXml(/<title>([\s\S]*?)<\/title>/.exec(info)?.[1]?.trim() ?? "");
  const idUrl = /<id>([\s\S]*?)<\/id>/.exec(info)?.[1]?.trim() ?? "";
  const id = idUrl.replace(/\/+$/, "").split("/").pop() ?? "";
  const cats = info.match(/<category\b[^>]*>/g) ?? [];
  let format: CitationFormat = "author-date";
  const fields: string[] = [];
  for (const c of cats) {
    const f = attr(c, "citation-format");
    if (f) format = f as CitationFormat;
    const field = attr(c, "field");
    if (field) fields.push(field);
  }
  const cls = attr(styleTag, "class") === "note" ? "note" : "in-text";
  const bibTag = /<bibliography\b[^>]*>/.exec(xml)?.[0] ?? null;
  const sfa = bibTag ? attr(bibTag, "second-field-align") : null;
  const [titleCasing, sentenceCaseScope] = TITLE_CASING[id] ?? inferTitleCasing(xml, format, fields);
  return {
    id,
    title,
    class: cls,
    format,
    defaultLocale: attr(styleTag, "default-locale"),
    hasBibliography: !!bibTag,
    bibliography: {
      hangingIndent: !!bibTag && attr(bibTag, "hanging-indent") === "true",
      lineSpacing: spacing(bibTag && attr(bibTag, "line-spacing")) || 1,
      entrySpacing: spacing(bibTag && attr(bibTag, "entry-spacing")),
      secondFieldAlign: sfa === "flush" || sfa === "margin" ? sfa : false,
    },
    fields,
    titleCasing,
    sentenceCaseScope,
  };
}
