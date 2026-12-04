/**
 * CiteEngine: a thin, defensive wrapper around citeproc-js.
 *
 * - Loads the style + every locale citeproc may request up front, because
 *   citeproc's sys.retrieveLocale is synchronous.
 * - Normalizes items before rendering (DOI prefixes, date parts, title casing
 *   per the style's manual — see StyleInfo.titleCasing).
 * - Never mutates citation state when previewing citations, so bibliography
 *   numbering stays in the bibliography's own order.
 * - Supports "pre-formatted" sources (`_preformatted`) that bypass citeproc.
 * - Works in the browser (fetch) and in node (inject `loader`).
 */
import CSL from "citeproc";
import type { CslItem, CslType } from "../types";
import { isCommonWord, isShouting, toSentenceCase, toTitleCase } from "../text/casing";
import { getLocaleXml, getStyleXml, styleInfo, type StyleInfo } from "./styles";

export type CitationMode = "parenthetical" | "narrative" | "note";

export type CiteLoader = {
  style(id: string): Promise<string>;
  /** Locale XML for a tag, already resolved to an available file (fallback en-US). */
  locale(lang: string): Promise<string>;
};

export type CiteEngineOptions = {
  format?: "html" | "text";
  loader?: CiteLoader;
  /** Apply the style's title-casing pipeline (default true). */
  transformTitles?: boolean;
};

export type CitationItemInput = {
  id: string;
  locator?: string;
  /** CSL locator label: "page", "chapter", "section", "paragraph", "figure", … (default "page"). */
  label?: string;
  prefix?: string;
  suffix?: string;
  suppressAuthor?: boolean;
};

export type BibliographyEntry = {
  id: string;
  html: string;
  text: string;
  /** Set when this item could not be rendered; html/text then hold a short placeholder. */
  error?: string;
};

export type BibliographyFormat = {
  hangingIndent: boolean;
  lineSpacing: number;
  entrySpacing: number;
  secondFieldAlign: false | "flush" | "margin";
};

export type BibliographyResult = {
  entries: BibliographyEntry[];
  format: BibliographyFormat;
  title: string;
  /** Items that failed to render. */
  errors: { id: string; message: string }[];
};

export type CitationResult = { html: string; text: string; error?: string };

/** Pre-formatted source: bypasses citeproc. */
type Preformatted = { id: string; html: string; text: string; intext: string };

const BIB_TITLES: Record<string, string> = {
  apa: "References",
  "apa-6th-edition": "References",
  "modern-language-association": "Works Cited",
  "modern-language-association-8th-edition": "Works Cited",
  "chicago-notes-bibliography": "Bibliography",
  "chicago-shortened-notes-bibliography": "Bibliography",
  "turabian-notes-bibliography": "Bibliography",
  "chicago-author-date": "References",
  "turabian-author-date": "References",
  "harvard-cite-them-right": "Reference list",
  "elsevier-harvard": "References",
  ieee: "References",
  "american-medical-association": "References",
  "nlm-citation-sequence": "References",
  "american-sociological-association": "References",
  "american-political-science-association": "References",
  "american-chemical-society": "References",
  "cse-name-year": "References",
  "cse-citation-sequence": "References",
  "cse-citation-name": "References",
  oscola: "Bibliography",
  "bluebook-law-review": "Bibliography",
};

/**
 * Styles whose manual is British but whose CSL file sets no default-locale
 * (so citeproc would use US quotes/punctuation): Cite Them Right uses
 * ‘single quotes’ with punctuation outside.
 */
const STYLE_LOCALE: Record<string, string> = {
  "harvard-cite-them-right": "en-GB",
  "harvard-anglia-ruskin-university": "en-GB",
  oscola: "en-GB",
};

/** Types whose `title` is an article-like (part) title. */
const ARTICLE_TYPES = new Set<CslType>([
  "article", "article-journal", "article-magazine", "article-newspaper", "chapter", "entry",
  "entry-dictionary", "entry-encyclopedia", "paper-conference", "post", "post-weblog", "review",
  "review-book", "webpage", "speech", "thesis", "report", "dataset", "manuscript", "interview",
  "personal_communication", "document",
]);

/** APA 7 §10.3/§10.5: the edited book / reference work / proceedings title in container-title is a book title → sentence case. */
const BOOK_CONTAINER_TYPES = new Set<CslType>(["chapter", "entry-encyclopedia", "entry-dictionary", "entry", "paper-conference"]);

const SMALL = new Set(["a", "an", "the", "and", "but", "or", "nor", "for", "so", "yet", "as", "at", "by", "in", "of", "off", "on", "per", "to", "up", "via", "vs", "with", "from", "into", "onto", "over", "upon", "than", "de", "la", "le", "van", "von"]);

/**
 * True when a title looks Title Cased (most significant words capitalized) —
 * only then is sentence-casing safe; titles already in sentence case are left
 * untouched so proper nouns survive.
 */
export function looksTitleCased(s: string): boolean {
  const words = s
    .replace(/[“”"‘’'().,:;!?[\]]/g, " ")
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w));
  const rest = words.slice(1).filter((w) => !SMALL.has(w.toLowerCase()));
  if (rest.length === 0) return false;
  const cap = rest.filter((w) => /^\p{Lu}/u.test(w)).length;
  // Short titles ("Introduction to Algorithms"): title case if every content word is
  // capitalized and at least one is an ordinary word a sentence-case title would lowercase.
  if (rest.length < 3) return cap === rest.length && rest.some((w) => /^\p{Lu}\p{Ll}+$/u.test(w) && isCommonWord(w.toLowerCase()));
  return cap / rest.length >= 0.75;
}

function hasLowercaseContentWord(s: string): boolean {
  return s.split(/[\s/–—-]+/).some((w) => /^\p{Ll}/u.test(w) && !SMALL.has(w.toLowerCase()) && !/^(des|du|et|für|und|del|della|do|da|dos|das|y|e|i|och|og|en|em|zur|zum)$/.test(w));
}

function toSentence(s: string): string {
  if (isShouting(s)) return toSentenceCase(s.toLowerCase());
  return looksTitleCased(s) ? toSentenceCase(s) : s;
}

function fixShouting(s: string): string {
  return isShouting(s) ? toTitleCase(s.toLowerCase()) : s;
}

function cleanDoi(doi: string): string {
  return doi
    .trim()
    .replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim();
}

function normDate(d: unknown): unknown {
  if (!d || typeof d !== "object") return d;
  const date = { ...(d as Record<string, unknown>) };
  const parts = date["date-parts"];
  if (Array.isArray(parts)) {
    const clean = parts
      .filter(Array.isArray)
      .map((p: unknown[]) =>
        p
          .map((x) => (typeof x === "string" && /^-?\d+$/.test(x.trim()) ? Number(x) : x))
          .filter((x) => typeof x === "number" && Number.isFinite(x)),
      )
      .filter((p) => p.length > 0);
    if (clean.length) date["date-parts"] = clean;
    else delete date["date-parts"];
  }
  if (!date["date-parts"] && !date.literal && !date.raw) return undefined;
  return date;
}

const DATE_FIELDS = ["issued", "accessed", "original-date", "event-date", "submitted"];
const TEXT_FIELDS_TO_TRIM = ["title", "container-title", "publisher", "publisher-place", "URL", "page"];

/** Normalized copy of an item, ready for citeproc. */
export function prepareItem(item: CslItem, info: StyleInfo, transformTitles = true): CslItem {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(item)) {
    if (k.startsWith("_") || v === null || v === undefined || v === "") continue;
    out[k] = typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v));
  }
  out.id = String(item.id);
  // citeproc expects strings for number-ish variables (volume: 8 → "8").
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "number") out[k] = String(v);
    else if (typeof v === "boolean" || (typeof v === "object" && v !== null && !Array.isArray(v) && !DATE_FIELDS.includes(k))) delete out[k];
  }
  if (!out.type) out.type = "document";
  for (const k of TEXT_FIELDS_TO_TRIM) if (typeof out[k] === "string") out[k] = (out[k] as string).replace(/\s+/g, " ").trim();
  for (const k of DATE_FIELDS) {
    if (k in out) {
      const d = normDate(out[k]);
      if (d) out[k] = d;
      else delete out[k];
    }
  }
  if (typeof out.DOI === "string") {
    out.DOI = cleanDoi(out.DOI);
    if (!out.DOI) delete out.DOI;
  }
  // A URL that is just the DOI link duplicates the DOI.
  if (typeof out.URL === "string" && out.DOI && /doi\.org\//i.test(out.URL as string)) {
    if (cleanDoi(out.URL as string).toLowerCase() === (out.DOI as string).toLowerCase()) delete out.URL;
  }
  for (const k of ["author", "editor", "translator", "container-author", "director", "collection-editor"]) {
    const names = out[k];
    if (Array.isArray(names)) {
      const clean = names.filter((n) => n && typeof n === "object" && (n.family || n.given || n.literal));
      if (clean.length) out[k] = clean;
      else delete out[k];
    }
  }
  // Short title for subsequent notes / author-less in-text citations
  // (CMOS 18 §13.32: the main title without the subtitle, omitting an initial A/An/The).
  if (typeof out.title === "string" && !out["title-short"]) {
    const m = /^(.{3,}?)(:|[?!])\s+\S/.exec(out.title as string);
    let main = m ? m[1] + (m[2] === ":" ? "" : m[2]) : null;
    const chicago = info.class === "note" || /^(chicago|turabian)/.test(info.id);
    if (chicago) {
      const base = main ?? (out.title as string);
      const dropped = base.replace(/^(A|An|The)\s+(?=\S)/, "");
      main = dropped !== base || main ? dropped : null;
    }
    if (main && main.split(/\s+/).length <= 8) out["title-short"] = main;
  }
  // APA 7 §10.4: "(Report No. 123)" — the APA CSL prints the label from `genre`.
  // APA 7 §9.25 / webpage examples: when the (group) author and the site name or
  // publisher are the same, omit the site name / publisher.
  if (/^apa/.test(info.id) && Array.isArray(out.author) && out.author.length === 1) {
    const a = out.author[0] as { literal?: string; family?: string; given?: string };
    const who = (a.literal ?? (!a.given ? a.family : "") ?? "").trim().toLowerCase();
    if (who) {
      const same = (v: unknown) => typeof v === "string" && v.trim().toLowerCase().replace(/^the /, "") === who.replace(/^the /, "");
      if (["webpage", "post", "post-weblog"].includes(out.type as string) && same(out["container-title"])) delete out["container-title"];
      if (same(out.publisher)) delete out.publisher;
    }
  }
  // The style only adds "No." for numeric numbers, so supply it for "NASA/CR-2018-220043".
  // CSE name-year's official style prints only the site name for web pages; the CSE
  // manual's form is "Author. Date. Title of page. Site name; [accessed …]. URL".
  if (/^cse-name-year/.test(info.id) && ["webpage", "post", "post-weblog"].includes(String(out.type)) && typeof out.title === "string") {
    const site = typeof out["container-title"] === "string" ? out["container-title"] : "";
    out["container-title"] = site ? `${out.title.replace(/[.\s]+$/, "")}. ${site}` : out.title;
  }
  // MLA 9 cites generative AI with the prompt as the title and the tool as the container:
  // "“Describe the symbolism...” prompt. ChatGPT, 13 Feb. version, OpenAI, 8 Mar. 2023, chat.openai.com."
  if (/^modern-language-association/.test(info.id) && out.type === "software" && /large language model/i.test(String(out.genre ?? "")) && typeof out.note === "string" && out.note.trim()) {
    const company = Array.isArray(out.author) ? (out.author as { literal?: string; family?: string }[]).map((a) => a.literal ?? a.family).filter(Boolean).join(", ") : "";
    const tool = String(out.title ?? "");
    const esc = (x: string) => x.replace(/&/g, "&#38;").replace(/</g, "&#60;").replace(/>/g, "&#62;");
    const prompt = esc(out.note.trim().replace(/^["\u201c]+|["\u201d]+$/g, ""));
    // The genre slot prints unquoted and uncapitalised, which is where MLA's description goes.
    out.type = "webpage";
    out.genre = `<span class="nocase">\u201c${prompt}\u201d prompt</span>`;
    out["container-title"] = [esc(tool), out.version ? `<span class="nocase">${esc(String(out.version))} version</span>` : ""].filter(Boolean).join(", ");
    if (company) out.publisher = company;
    delete out.title;
    delete out.author;
    delete out.version;
    delete out.note;
  }
  // APA 7 cites Wikipedia with no author or publisher: "Oil painting. (2019). In Wikipedia."
  // (APA's CSL otherwise promotes the publisher of encyclopedia entries to author.)
  if (/^apa/.test(info.id) && /^wikipedia$/i.test(String(out["container-title"] ?? "")) && !(Array.isArray(out.author) && out.author.length)) {
    delete out.publisher;
  }
  if (/^apa/.test(info.id) && out.type === "report" && out.number) {
    const genre = (out.genre as string | undefined) ?? "Report";
    out.genre = /^\d+$/.test(String(out.number)) || /\bNo\.$/.test(genre) ? genre : `${genre} No.`;
  }
  // MLA 9 §2.164: omit http:// or https:// from URLs (DOIs keep https://doi.org/).
  if (/^modern-language-association/.test(info.id) && typeof out.URL === "string") {
    out.URL = (out.URL as string).replace(/^https?:\/\//i, "");
  }
  if (transformTitles) {
    const type = out.type as CslType;
    const casing = info.titleCasing;
    const titleFields = ["title", "title-short"];
    for (const f of titleFields) {
      const v = out[f];
      if (typeof v !== "string") continue;
      if (casing === "sentence" && (info.sentenceCaseScope === "all" || ARTICLE_TYPES.has(type))) out[f] = toSentence(v);
      else out[f] = fixShouting(v);
    }
    const ct = out["container-title"];
    if (typeof ct === "string") {
      if (casing === "sentence" && info.sentenceCaseScope === "all" && BOOK_CONTAINER_TYPES.has(type)) out["container-title"] = toSentence(ct);
      else {
        const fixed = fixShouting(ct);
        // Sentence-case styles (APA §9.25) keep periodical names exactly as the
        // publisher styles them, but their CSL files title-case container-title —
        // protect deliberately lowercase words ("Revue canadienne des sciences").
        out["container-title"] =
          casing === "sentence" && /\p{Ll}/u.test(fixed) && hasLowercaseContentWord(fixed) && !/<span class="nocase">/.test(fixed)
            ? `<span class="nocase">${fixed}</span>`
            : fixed;
      }
    }
  }
  return out as CslItem;
}

// ---------------------------------------------------------------- html helpers

const ALLOWED_TAGS = new Set(["i", "b", "em", "strong", "sup", "sub", "span", "div", "br"]);
const ALLOWED_STYLE = /^(font-variant:\s*small-caps|font-style:\s*(normal|italic)|font-weight:\s*(normal|bold)|text-decoration:\s*underline|vertical-align:\s*(sub|super|baseline));?$/i;

/** Whitelist sanitizer for citeproc (and pre-formatted) HTML. */
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|template)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (m, tag: string, attrs: string) => {
      const t = tag.toLowerCase();
      if (!ALLOWED_TAGS.has(t)) return "";
      if (m.startsWith("</")) return `</${t}>`;
      let keep = "";
      const cls = /\bclass\s*=\s*"([^"]*)"/i.exec(attrs)?.[1];
      if (cls && /^csl-[a-z-]+( csl-[a-z-]+)*$/.test(cls)) keep += ` class="${cls}"`;
      const style = /\bstyle\s*=\s*"([^"]*)"/i.exec(attrs)?.[1]?.trim();
      if (style && style.split(";").filter(Boolean).every((s) => ALLOWED_STYLE.test(s.trim()))) keep += ` style="${style}"`;
      return `<${t}${keep}>`;
    })
    // Escape any "<" that doesn't open one of the clean tags emitted above, so a broken
    // fragment ("<scr") can't join up with markup that follows it.
    .replace(/<(?!\/?(?:i|b|em|strong|sup|sub|span|div|br)(?: class="csl-[a-z -]+")?(?: style="[^"<>]*")?>)/gi, "&lt;");
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Plain text from (sanitized) citeproc HTML. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<\/div>\s*<div class="csl-(right-inline|indent)">/g, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t\n]+/g, " ")
    .trim();
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function entryInner(html: string): string {
  const m = /^\s*<div class="csl-entry"[^>]*>([\s\S]*)<\/div>\s*$/.exec(html);
  return (m ? m[1] : html).replace(/>\s*\n\s*</g, "><").trim();
}

/**
 * citeproc's range formatters (Chicago's page-range-format especially) read a
 * shared variable that can be null in some inputs, which throws "Cannot read
 * properties of null" and loses the whole entry. Fall back to a plain en-dash
 * range instead.
 */
function guardManglers(engine: unknown) {
  const fun = (engine as { fun?: Record<string, unknown> }).fun;
  if (!fun) return;
  for (const key of Object.keys(fun)) {
    if (!/_mangler$/.test(key) || typeof fun[key] !== "function") continue;
    const orig = fun[key] as (s: string, ...rest: unknown[]) => string;
    fun[key] = (s: string, ...rest: unknown[]) => {
      try {
        return orig(s, ...rest);
      } catch {
        return String(s).replace(/(\d)\s*[-‐‑–]\s*(\d)/g, "$1–$2");
      }
    };
  }
}

function errMsg(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.length > 200 ? m.slice(0, 200) + "…" : m;
}

// ---------------------------------------------------------------- engine

type Sys = {
  retrieveLocale(lang: string): string;
  retrieveItem(id: string): CslItem;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CslEngine = any;

const defaultLoader: CiteLoader = { style: getStyleXml, locale: getLocaleXml };

export class CiteEngine {
  readonly styleId: string;
  readonly info: StyleInfo;
  readonly lang: string;
  private readonly xml: string;
  private readonly locales: Map<string, string>;
  private readonly forceLang: boolean;
  private readonly format: "html" | "text";
  private readonly transformTitles: boolean;
  private readonly sys: Sys;
  private engine: CslEngine;
  private scratch: CslEngine | null = null;
  private items = new Map<string, CslItem>();
  private order: string[] = [];
  private pre = new Map<string, Preformatted>();
  private badItems = new Map<string, string>();
  private bibCache: BibliographyResult | null = null;
  /** Numeric styles number their citations; fixed per style, so worked out once. */
  private readonly isNumeric: boolean;

  private constructor(styleId: string, xml: string, info: StyleInfo, lang: string, forceLang: boolean, locales: Map<string, string>, opts: CiteEngineOptions) {
    this.styleId = styleId;
    this.xml = xml;
    this.info = { ...info, id: styleId, ...(info.title ? {} : { title: styleId }) };
    this.lang = lang;
    this.forceLang = forceLang;
    this.locales = locales;
    this.format = opts.format ?? "html";
    this.transformTitles = opts.transformTitles ?? true;
    this.isNumeric = info.format === "numeric" || /<text\b[^>]*variable="citation-number"/.test(/<citation\b[\s\S]*?<\/citation>/.exec(xml)?.[0] ?? "");
    this.sys = {
      retrieveLocale: (l: string) => this.localeFor(l),
      retrieveItem: (id: string) => this.items.get(String(id)) as CslItem,
    };
    this.engine = this.newEngine();
  }

  static async create(styleId: string, lang?: string, opts: CiteEngineOptions = {}): Promise<CiteEngine> {
    const loader = opts.loader ?? defaultLoader;
    const xml = await loader.style(styleId);
    if (!/<style\b/.test(xml)) throw new Error(`"${styleId}" is not a CSL style`);
    const info = styleInfo(xml);
    const effective = lang || STYLE_LOCALE[styleId] || info.defaultLocale || "en-US";
    const wanted = [...new Set([effective, info.defaultLocale, "en-US"].filter((x): x is string => !!x))];
    const locales = new Map<string, string>();
    await Promise.all(
      wanted.map(async (l) => {
        try {
          const x = await loader.locale(l);
          locales.set(l, x);
          const tag = /xml:lang="([^"]+)"/.exec(x)?.[1];
          if (tag && !locales.has(tag)) locales.set(tag, x);
        } catch {
          /* falls back to en-US below */
        }
      }),
    );
    if (!locales.has("en-US")) throw new Error("Couldn't load the en-US locale");
    return new CiteEngine(styleId, xml, info, effective, !!lang || !!STYLE_LOCALE[styleId], locales, opts);
  }

  private localeFor(l: string): string {
    const hit = this.locales.get(l);
    if (hit) return hit;
    const base = l.split("-")[0].toLowerCase();
    for (const [k, v] of this.locales) if (k.split("-")[0].toLowerCase() === base) return v;
    return this.locales.get("en-US")!;
  }

  /** Whether the style leaves this item out of the bibliography. Pass one probe engine for a whole pass. */
  private printsNothing(id: string, probe: CslEngine = this.newEngine()): boolean {
    try {
      probe.updateItems([id]);
      const [, strings] = probe.makeBibliography() as [unknown, string[]];
      return !strings.length || !htmlToText(entryInner(strings[0])).trim();
    } catch {
      return true;
    }
  }

  private newEngine(): CslEngine {
    const e = new CSL.Engine(this.sys, this.xml, this.lang, this.forceLang);
    e.setOutputFormat("html");
    guardManglers(e);
    return e;
  }

  private scratchEngine(): CslEngine {
    this.scratch ??= this.newEngine();
    return this.scratch;
  }

  /** Replaces the registry. Bibliography order for numeric styles = this order. */
  setItems(items: CslItem[]): void {
    this.items.clear();
    this.pre.clear();
    this.badItems.clear();
    this.order = [];
    this.bibCache = null;
    const seen = new Set<string>();
    for (const raw of items) {
      if (!raw || raw.id === undefined || raw.id === null) continue;
      const id = String(raw.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const preText = raw._preformatted;
      if (typeof preText === "string" && preText.trim()) {
        const html = sanitizeHtml(preText.trim());
        const text = htmlToText(html);
        const intext = typeof raw._intext === "string" && raw._intext.trim() ? raw._intext.trim() : deriveIntext(text);
        this.pre.set(id, { id, html, text, intext });
        this.order.push(id);
        continue;
      }
      try {
        this.items.set(id, prepareItem(raw, this.info, this.transformTitles));
      } catch (e) {
        this.badItems.set(id, errMsg(e));
      }
      this.order.push(id);
    }
    this.register();
  }

  private citeprocIds(): string[] {
    return this.order.filter((id) => this.items.has(id) && !this.badItems.has(id));
  }

  /** Register items with citeproc; isolate items that make citeproc throw. */
  private register(): void {
    const ids = this.citeprocIds();
    // citeproc caches items by id, so an edited item would keep rendering its old
    // data. A fresh processor per update is cheap and always reflects the edit.
    this.engine = this.newEngine();
    try {
      this.engine.updateItems(ids);
      if (this.info.hasBibliography) this.engine.makeBibliography();
      return;
    } catch {
      /* find the culprit(s) */
    }
    for (const id of ids) {
      const probe = this.newEngine();
      try {
        probe.updateItems([id]);
        if (this.info.hasBibliography) probe.makeBibliography();
        probe.previewCitationCluster({ citationItems: [{ id }], properties: { noteIndex: 0 } }, [], [], "html");
      } catch (e) {
        this.badItems.set(id, errMsg(e));
      }
    }
    this.engine = this.newEngine();
    try {
      this.engine.updateItems(this.citeprocIds());
    } catch (e) {
      for (const id of this.citeprocIds()) this.badItems.set(id, errMsg(e));
      this.engine = this.newEngine();
    }
  }

  /** Bibliography title per manual (APA "References", MLA "Works Cited", …) or the locale term. */
  bibliographyTitle(): string {
    const known = BIB_TITLES[this.styleId];
    if (known && this.lang.toLowerCase().startsWith("en")) return known;
    let term = "";
    try {
      term = this.info.class === "note" ? this.engine.getTerm("bibliography") : this.engine.getTerm("reference", "long", 1);
    } catch {
      /* ignore */
    }
    if (!term) return known ?? (this.info.class === "note" ? "Bibliography" : "References");
    return term.charAt(0).toUpperCase() + term.slice(1);
  }

  bibliography(): BibliographyResult {
    if (this.bibCache) return this.bibCache;
    const fmt = this.info.bibliography;
    const entries: BibliographyEntry[] = [];
    const errors: { id: string; message: string }[] = [];
    let rendered: { id: string; html: string; text: string }[] = [];
    if (this.info.hasBibliography && this.citeprocIds().length) {
      try {
        const [params, strings] = this.engine.makeBibliography() as [{ entry_ids: string[][] }, string[]];
        let ids = params.entry_ids.map((x) => String(x[0]));
        // citeproc drops entries a style prints nothing for (e.g. APA personal
        // communications) from the strings but keeps their ids, which would shift
        // every later entry onto the wrong source. Find and remove those ids.
        if (ids.length !== strings.length) {
          // One processor for the whole check: building one per item made large
          // bibliographies take seconds. Items can't change during this pass.
          const probe = this.newEngine();
          ids = ids.filter((id) => !this.printsNothing(id, probe));
        }
        if (ids.length !== strings.length) throw new Error("Bibliography entries didn't line up with sources.");
        rendered = strings.map((s, i) => {
          const html = sanitizeHtml(postProcess(entryInner(s), this.styleId));
          return { id: ids[i], html, text: htmlToText(html) };
        });
      } catch (e) {
        for (const id of this.citeprocIds()) this.badItems.set(id, errMsg(e));
      }
    } else if (!this.info.hasBibliography) {
      // Note styles without a bibliography: list the full notes instead.
      rendered = this.citeprocIds().map((id) => {
        const c = this.citation([{ id }], "note");
        return { id, html: c.html, text: c.text };
      });
    }
    // Merge pre-formatted entries.
    const pre = this.order.filter((id) => this.pre.has(id)).map((id) => this.pre.get(id)!);
    if (this.isNumeric) {
      let n = rendered.length;
      const sample = rendered[0]?.html ?? "";
      for (const p of pre) {
        n += 1;
        rendered.push({ id: p.id, html: numberedLike(sample, n, p.html), text: numberedLikeText(rendered[0]?.text ?? "", n, p.text) });
      }
    } else {
      // Sort keys computed once per entry rather than once per comparison.
      const keys = rendered.map((r) => sortKey(r.text));
      for (const p of pre) {
        const key = sortKey(p.text);
        let at = keys.findIndex((k) => k.localeCompare(key, this.lang, { sensitivity: "base" }) > 0);
        if (at < 0) at = rendered.length;
        rendered.splice(at, 0, { id: p.id, html: p.html, text: p.text });
        keys.splice(at, 0, key);
      }
    }
    entries.push(...rendered);
    for (const [id, message] of this.badItems) {
      errors.push({ id, message });
      entries.push({ id, html: `<i>Couldn’t format this source.</i>`, text: "Couldn’t format this source.", error: message });
    }
    if (this.format === "text") for (const e of entries) e.html = escapeHtml(e.text);
    this.bibCache = {
      entries,
      format: {
        hangingIndent: fmt.hangingIndent,
        lineSpacing: fmt.lineSpacing,
        entrySpacing: fmt.entrySpacing,
        secondFieldAlign: fmt.secondFieldAlign,
      },
      title: this.bibliographyTitle(),
      errors,
    };
    return this.bibCache;
  }

  /** Number of an item in bibliography() order (numeric styles), 1-based; 0 if absent. */
  numberOf(id: string): number {
    return this.bibliography().entries.findIndex((e) => e.id === id && !e.error) + 1;
  }

  private toCitationItems(items: CitationItemInput[]): Record<string, unknown>[] {
    return items.map((it) => {
      const ci: Record<string, unknown> = { id: String(it.id) };
      if (it.locator) {
        ci.locator = it.locator;
        ci.label = it.label || "page";
      }
      if (it.prefix) ci.prefix = it.prefix;
      if (it.suffix) ci.suffix = it.suffix;
      if (it.suppressAuthor) ci["suppress-author"] = true;
      return ci;
    });
  }

  /**
   * Stateless cluster from the registry (makeCitationCluster): numbers come
   * from bibliography order and nothing is registered.
   */
  private make(items: CitationItemInput[]): string {
    return this.engine.makeCitationCluster(this.toCitationItems(items)) as string;
  }

  /** citeproc preview (restores registry state); needed for cluster modes and notes. */
  private preview(items: CitationItemInput[], noteIndex: number, mode?: "composite" | "author-only" | "suppress-author", engine: CslEngine = this.engine): string {
    const citation: Record<string, unknown> = {
      citationItems: this.toCitationItems(items),
      properties: mode ? { noteIndex, mode } : { noteIndex },
    };
    return engine.previewCitationCluster(citation, [], [], "html") as string;
  }

  private result(html: string, error?: string): CitationResult {
    const clean = sanitizeHtml(postProcess(html, this.styleId));
    const text = htmlToText(clean);
    return { html: this.format === "text" ? escapeHtml(text) : clean, text, ...(error ? { error } : {}) };
  }

  /**
   * In-text citation or footnote for one or more items. Pure: does not change
   * bibliography order, numbering or disambiguation.
   */
  citation(items: CitationItemInput[], mode: CitationMode = "parenthetical"): CitationResult {
    const valid = items.filter((i) => this.items.has(String(i.id)) || this.pre.has(String(i.id)));
    const bad = items.find((i) => this.badItems.has(String(i.id)));
    if (!valid.length) {
      return this.result("", bad ? this.badItems.get(String(bad.id)) : items.length ? "Unknown source" : undefined);
    }
    const note = this.info.class === "note";
    const cp = valid.filter((i) => this.items.has(String(i.id)) && !this.badItems.has(String(i.id)));
    const pf = valid.filter((i) => this.pre.has(String(i.id))).map((i) => this.pre.get(String(i.id))!);
    try {
      let html = "";
      if (note) {
        html = cp.length ? this.preview(cp, 1) : "";
        if (pf.length) html = [html.replace(/\.\s*$/, ""), ...pf.map((p) => p.html.replace(/\.\s*$/, ""))].filter(Boolean).join("; ") + ".";
      } else if (mode === "narrative") {
        html = this.narrative(cp, pf);
      } else {
        html = cp.length ? this.make(cp) : "";
        if (pf.length) html = this.mergePreformatted(html, pf);
      }
      return this.result(html, bad ? this.badItems.get(String(bad.id)) : undefined);
    } catch (e) {
      return this.result("", errMsg(e));
    }
  }

  private andTerm(): string {
    try {
      return this.engine.getTerm("and") || "and";
    } catch {
      return "and";
    }
  }

  private joinList(parts: string[]): string {
    if (parts.length <= 1) return parts.join("");
    const and = this.andTerm();
    if (parts.length === 2) return `${parts[0]} ${and} ${parts[1]}`;
    return `${parts.slice(0, -1).join(", ")}, ${and} ${parts[parts.length - 1]}`;
  }

  private narrative(cp: CitationItemInput[], pf: Preformatted[]): string {
    const parts: string[] = [];
    for (const it of cp) {
      if (this.isNumeric) {
        const who = narrativeNames(this.items.get(String(it.id))!, this.andTerm());
        const num = this.make([it]);
        parts.push(who ? `${escapeHtml(who)} ${num}` : num);
      } else if (it.suppressAuthor) {
        parts.push(this.make([it]));
      } else if (this.info.format === "author") {
        // MLA: the author is named in the prose; only a locator goes in parentheses — "Grady et al. (12)".
        const who = this.preview([it], 0, "author-only");
        parts.push(it.locator ? `${who} ${this.make([{ ...it, suppressAuthor: true }])}` : who);
      } else {
        let s = this.preview([it], 0, "composite");
        // APA 7 §8.17: "and" in narrative citations, "&" only inside parentheses.
        if (/^apa/.test(this.styleId)) s = apaNarrativeAnd(s);
        parts.push(s);
      }
    }
    for (const p of pf) parts.push(this.isNumeric ? `[${this.numberOf(p.id)}]` : escapeHtml(p.intext));
    return this.joinList(parts);
  }

  /** Insert pre-formatted in-text bodies into a citeproc cluster (or build one). */
  private mergePreformatted(html: string, pf: Preformatted[]): string {
    const layout = /<citation\b[\s\S]*?<layout\b([^>]*)>/.exec(this.xml)?.[1] ?? "";
    const prefix = /prefix="([^"]*)"/.exec(layout)?.[1] ?? (this.isNumeric ? "[" : "(");
    const suffix = /suffix="([^"]*)"/.exec(layout)?.[1] ?? (this.isNumeric ? "]" : ")");
    const delim = /delimiter="([^"]*)"/.exec(layout)?.[1] ?? (this.isNumeric ? "," : "; ");
    const sup = /vertical-align="sup"/.test(layout);
    const bodies = pf.map((p) => (this.isNumeric ? String(this.numberOf(p.id)) : escapeHtml(p.intext)));
    if (!html) {
      const s = decodeEntities(prefix) + bodies.join(decodeEntities(delim)) + decodeEntities(suffix);
      return sup ? `<sup>${s}</sup>` : s;
    }
    const suf = decodeEntities(suffix);
    const extra = decodeEntities(delim) + bodies.join(decodeEntities(delim));
    const closeSup = html.endsWith("</sup>") ? "</sup>" : "";
    const core = closeSup ? html.slice(0, -closeSup.length) : html;
    if (suf && core.endsWith(suf)) return core.slice(0, -suf.length) + extra + suf + closeSup;
    return core + extra + closeSup;
  }

  /**
   * Footnote text for an item in a note style. `subsequent: true` gives the
   * short form used after the first citation (or "Ibid." per the style).
   */
  noteCitation(id: string, opts: { subsequent?: boolean; locator?: string; label?: string } = {}): CitationResult {
    const item: CitationItemInput = { id, locator: opts.locator, label: opts.label };
    if (this.pre.has(id)) return this.result(this.pre.get(id)!.html);
    if (!this.items.has(id) || this.badItems.has(id)) return this.result("", this.badItems.get(id) ?? "Unknown source");
    if (!opts.subsequent) return this.citation([item], "note");
    try {
      // Throwaway state on the scratch engine: first note, an intervening note
      // (so the style doesn't produce "Ibid."), then the subsequent note.
      const e = this.scratchEngine();
      e.restoreProcessorState([]);
      e.updateItems(this.citeprocIds());
      const other = this.citeprocIds().find((x) => x !== id);
      const cites: [Record<string, unknown>, number][] = [
        [{ citationID: "n1", citationItems: [{ id }], properties: { noteIndex: 1 } }, 1],
      ];
      if (other) cites.push([{ citationID: "n2", citationItems: [{ id: other }], properties: { noteIndex: 2 } }, 2]);
      const pre: [string, number][] = [];
      for (const [c, n] of cites) {
        e.processCitationCluster(c, pre, []);
        pre.push([c.citationID as string, n]);
      }
      const target = { citationID: "n3", citationItems: this.toCitationItems([item]), properties: { noteIndex: 3 } };
      const [, out] = e.processCitationCluster(target, pre, []) as [unknown, [number, string, string][]];
      const mine = out.find((o) => o[2] === "n3");
      return this.result(mine ? mine[1] : "");
    } catch (err) {
      return this.result("", errMsg(err));
    }
  }
}

// ---------------------------------------------------------------- helpers

/**
 * Targeted fixes where the official CSL file deviates from the manual
 * (see KNOWN_DEVIATIONS.md). Applied to rendered HTML.
 */
export function postProcess(html: string, styleId: string): string {
  let out = html;
  if (/^modern-language-association/.test(styleId)) {
    // MLA 9 §2.97: seasons are lowercase in works-cited entries ("spring 2010").
    out = out.replace(/\b(Spring|Summer|Fall|Autumn|Winter)(\s+\d{4})/g, (_m, s: string, y: string) => s.toLowerCase() + y);
  }
  if (styleId === "ieee") {
    // IEEE Reference Guide: "…, pp. 612–617, doi: 10.…" (comma, not period, before doi).
    out = out.replace(/\.\s+doi:\s/g, ", doi: ");
    // "vol. 91, no. 6, Aug. 2007, Art. no. 061103." — article number after the date.
    out = out.replace(
      /(, Art\. no\. [^,<]+?)(, (?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.? (?:\d{1,2}(?:–\d{1,2})?, )?)?\d{4})(?=[.,]|$)/,
      "$2$1",
    );
  }
  return out;
}

function sortKey(text: string): string {
  return text.replace(/^[\s“"‘'(\[]+/, "").toLowerCase();
}

/** "Smith, John. Title…" → "Smith"; up to four words before the first period/paren. */
export function deriveIntext(text: string): string {
  let head = text.split(/[.(]/)[0].replace(/[“”"]/g, "").trim();
  // "Surname, Given" → "Surname"
  if (/^[^,]+, [^,]+$/.test(head)) head = head.split(",")[0];
  const words = head.split(/\s+/).slice(0, 4).join(" ").replace(/[,;:]+$/, "");
  return words || text.slice(0, 30);
}

/** Pre-formatted numeric entry styled like the first rendered entry's number. */
function numberedLike(sampleHtml: string, n: number, html: string): string {
  const m = /^<div class="csl-left-margin">([\s\S]*?)<\/div>/.exec(sampleHtml);
  if (m) {
    const label = m[1].replace(/\d+/, String(n));
    return `<div class="csl-left-margin">${label}</div><div class="csl-right-inline">${html}</div>`;
  }
  const lead = /^(\[?\(?)1(\.|\]|\))?\s/.exec(htmlToText(sampleHtml));
  return lead ? `${lead[1]}${n}${lead[2] ?? ""} ${html}` : `${n}. ${html}`;
}

function numberedLikeText(sampleText: string, n: number, text: string): string {
  const lead = /^(\[?\(?)1(\.|\]|\))?\s/.exec(sampleText);
  return lead ? `${lead[1]}${n}${lead[2] ?? ""} ${text}` : `${n}. ${text}`;
}

/** Author part of a narrative citation for numeric styles: "Smith", "Smith and Lee", "Smith et al.". */
function narrativeNames(item: CslItem, and: string): string {
  const names = item.author ?? item.editor ?? [];
  const nm = (n: { family?: string; literal?: string; "non-dropping-particle"?: string }) =>
    n.literal ?? [n["non-dropping-particle"], n.family].filter(Boolean).join(" ");
  if (!names.length) return "";
  if (names.length === 1) return nm(names[0]);
  if (names.length === 2) return `${nm(names[0])} ${and} ${nm(names[1])}`;
  return `${nm(names[0])} et al.`;
}

/** Replace "&" between author names (before the opening parenthesis) with "and". */
function apaNarrativeAnd(html: string): string {
  const i = html.indexOf(" (");
  if (i < 0) return html;
  return html.slice(0, i).replace(/,? &#38; | &amp; | & /g, (m) => (m.startsWith(",") ? ", and " : " and ")) + html.slice(i);
}
