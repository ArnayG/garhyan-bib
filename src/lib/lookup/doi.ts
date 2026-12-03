/**
 * DOI lookup: Crossref REST API (richest structured data) and doi.org content
 * negotiation (covers Crossref, DataCite, mEDRA, JaLC, ...) in parallel, then
 * the DataCite REST API as a last resort.
 */
import type { CslItem, CslName } from "../types";
import { normalizeDoi } from "../text/identifiers";
import { apiJson } from "./fetch";
import { CSL_TYPES, firstStr, isoDate, stripMarkup, tidyTitle } from "./util";

export type Found = { item: Partial<CslItem>; provider: string; warnings?: string[] };

const CROSSREF_TYPES: Record<string, CslItem["type"]> = {
  "journal-article": "article-journal",
  "proceedings-article": "paper-conference",
  "book-chapter": "chapter",
  "book-section": "chapter",
  "book-part": "chapter",
  "book-track": "chapter",
  "reference-entry": "entry",
  book: "book",
  "edited-book": "book",
  monograph: "book",
  "reference-book": "book",
  "book-set": "book",
  "book-series": "book",
  proceedings: "book",
  "proceedings-series": "book",
  "posted-content": "article",
  dissertation: "thesis",
  report: "report",
  "report-series": "report",
  "report-component": "report",
  dataset: "dataset",
  database: "dataset",
  component: "document",
  standard: "standard",
  "standard-series": "standard",
  "peer-review": "review",
  journal: "periodical",
  "journal-issue": "periodical",
  "journal-volume": "periodical",
  grant: "document",
  other: "document",
  // CSL-ish names some agencies emit
  "article-journal": "article-journal",
  "paper-conference": "paper-conference",
};

export function mapCrossrefType(t: unknown, subtype?: unknown): CslItem["type"] {
  const s = String(t ?? "").toLowerCase();
  if (s === "posted-content" || subtype === "preprint") return "article";
  if (CROSSREF_TYPES[s]) return CROSSREF_TYPES[s];
  if (CSL_TYPES.has(s)) return s as CslItem["type"];
  return "article-journal";
}

function arr(v: unknown): unknown[] {
  return v == null ? [] : Array.isArray(v) ? v : [v];
}

function strs(v: unknown): string[] {
  return arr(v)
    .map((x) => (typeof x === "string" ? stripMarkup(x) : typeof x === "object" && x ? stripMarkup((x as { name?: string }).name ?? "") : ""))
    .filter(Boolean);
}

function crossrefNames(v: unknown): CslName[] | undefined {
  const out: CslName[] = [];
  for (const a of arr(v)) {
    if (!a || typeof a !== "object") continue;
    const o = a as Record<string, unknown>;
    const family = typeof o.family === "string" ? stripMarkup(o.family) : "";
    const given = typeof o.given === "string" ? stripMarkup(o.given) : "";
    const name = typeof o.name === "string" ? stripMarkup(o.name) : typeof o.literal === "string" ? stripMarkup(o.literal) : "";
    const n: CslName = {};
    if (family) {
      n.family = family;
      if (given) n.given = given;
      for (const k of ["suffix", "non-dropping-particle", "dropping-particle"] as const) if (typeof o[k] === "string" && o[k]) n[k] = o[k] as string;
    } else if (name) n.literal = name;
    else if (given) n.literal = given;
    else continue;
    out.push(n);
  }
  return out.length ? out : undefined;
}

function crossrefDate(m: Record<string, unknown>, ...keys: string[]) {
  for (const k of keys) {
    const d = m[k] as { "date-parts"?: (number | string | null)[][] } | string | undefined;
    if (!d) continue;
    if (typeof d === "string") {
      const p = isoDate(d);
      if (p) return p;
      continue;
    }
    const parts = d["date-parts"]?.[0]?.filter((x) => x != null && x !== "").map(Number);
    if (parts && parts.length && Number.isFinite(parts[0]) && parts[0] > 0) return { "date-parts": [parts] };
  }
  return undefined;
}

/**
 * Convert a Crossref "message" (REST API) or a content-negotiation CSL record
 * (which for Crossref DOIs is basically the same shape with strings instead of
 * arrays) into a clean CSL item.
 */
export function crossrefToCsl(m: Record<string, unknown>): { item: Partial<CslItem>; warnings: string[] } {
  const warnings: string[] = [];
  const type = mapCrossrefType(m.type, m.subtype);
  const rawType = String(m.type ?? "");
  const item: Partial<CslItem> = { type };

  const title = tidyTitle(firstStr(m.title));
  const subtitle = tidyTitle(firstStr(m.subtitle));
  if (title) {
    item.title = subtitle && !title.toLowerCase().includes(subtitle.toLowerCase()) ? `${title.replace(/[:\s]+$/, "")}: ${subtitle}` : title;
  }
  const shortTitle = firstStr(m["short-title"]);
  if (shortTitle && shortTitle !== item.title) item["title-short"] = tidyTitle(shortTitle);

  const containers = strs(m["container-title"]).map((s) => tidyTitle(s, { keepPeriod: true })!).filter(Boolean);
  if (containers.length) {
    if ((type === "chapter" || type === "paper-conference" || type === "entry") && containers.length > 1) {
      item["container-title"] = containers[containers.length - 1];
      item["collection-title"] = containers[0];
    } else {
      item["container-title"] = containers[0];
    }
  }
  const shortContainer = firstStr(m["short-container-title"]) ?? firstStr(m["container-title-short"]) ?? firstStr(m["journalAbbreviation"]);
  if (shortContainer && shortContainer !== item["container-title"]) item["container-title-short"] = shortContainer;

  item.author = crossrefNames(m.author);
  const editor = crossrefNames(m.editor);
  if (editor) item.editor = editor;
  const translator = crossrefNames(m.translator);
  if (translator) item.translator = translator;
  const chair = crossrefNames(m.chair);
  if (!item.author && chair) item.author = chair;

  item.issued =
    type === "article-journal"
      ? crossrefDate(m, "published-print", "issued", "published-online", "published", "created")
      : crossrefDate(m, "issued", "published-print", "published-online", "published", "posted", "created");
  if (type === "article" && rawType === "posted-content") item.issued = crossrefDate(m, "posted", "issued", "published", "created");

  for (const k of ["volume", "issue", "edition"] as const) {
    const v = firstStr(m[k]);
    if (v) item[k] = v;
  }
  if (!item.edition && m["edition-number"]) item.edition = firstStr(m["edition-number"]);
  let page = firstStr(m.page);
  const articleNumber = firstStr(m["article-number"]) ?? firstStr(m.number);
  if (page) page = page.replace(/\s*[-‐‑‒–—]+\s*/g, "-");
  if (!page && articleNumber) page = articleNumber;
  if (articleNumber && type === "article-journal") item.number = articleNumber;
  if (page) item.page = page;

  const publisher = firstStr(m.publisher);
  const institution = strs(m.institution);
  if (rawType === "posted-content" || m.subtype === "preprint") {
    item.genre = "Preprint";
    const doiStr = String(m.DOI ?? "");
    const knownServer = /^10\.1101\//.test(doiStr) ? "bioRxiv" : /^10\.2139\//.test(doiStr) ? "SSRN" : /^10\.21203\//.test(doiStr) ? "Research Square" : /^10\.20944\//.test(doiStr) ? "Preprints" : /^10\.31234\//.test(doiStr) ? "PsyArXiv" : /^10\.26434\//.test(doiStr) ? "ChemRxiv" : undefined;
    const server = institution[0] ?? knownServer;
    item.publisher = server ?? publisher;
    const preprintOf = (m.relation as Record<string, { id?: string; "id-type"?: string }[]> | undefined)?.["is-preprint-of"];
    const pub = preprintOf?.find((r) => r["id-type"] === "doi")?.id;
    if (pub) warnings.push(`A peer-reviewed version of this preprint was published (DOI ${pub}); consider citing that instead.`);
  } else if ((type === "thesis" || type === "report") && institution.length) {
    item.publisher = institution[0];
  } else if (publisher) {
    item.publisher = publisher;
  }
  const place = firstStr(m["publisher-location"]) ?? firstStr(m["publisher-place"]);
  if (place) item["publisher-place"] = place;

  const ev = m.event;
  if (ev && typeof ev === "object" && !Array.isArray(ev)) {
    const e = ev as Record<string, unknown>;
    if (typeof e.name === "string") item["event-title"] = stripMarkup(e.name);
    if (typeof e.location === "string") item["event-place"] = stripMarkup(e.location);
  } else if (typeof ev === "string") {
    item["event-title"] = stripMarkup(ev);
  }
  if (typeof m["event-title"] === "string") item["event-title"] = stripMarkup(m["event-title"]);

  const issnTypes = arr(m["issn-type"]) as { value?: string; type?: string }[];
  const issn = issnTypes.find((x) => x.type === "print")?.value ?? strs(m.ISSN)[0];
  if (issn) item.ISSN = issn;
  const isbnTypes = arr(m["isbn-type"]) as { value?: string; type?: string }[];
  const isbn = isbnTypes.find((x) => x.type === "print")?.value ?? strs(m.ISBN)[0];
  if (isbn) item.ISBN = isbn;

  const doi = normalizeDoi(String(m.DOI ?? "")) ?? (typeof m.DOI === "string" ? m.DOI.toLowerCase() : undefined);
  if (doi) {
    item.DOI = doi;
    item.URL = `https://doi.org/${doi}`;
  } else if (typeof m.URL === "string") item.URL = m.URL;
  const lang = firstStr(m.language);
  if (lang && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(lang)) item.language = lang;
  if (typeof m.abstract === "string") item.abstract = m.abstract;
  for (const k of ["PMID", "PMCID", "version", "medium", "genre", "number", "collection-title", "collection-number", "archive", "archive_location", "dimensions", "status"]) {
    const v = m[k];
    if (item[k] == null && (typeof v === "string" || typeof v === "number") && String(v).trim()) item[k] = typeof v === "string" ? stripMarkup(v) : v;
  }
  if (rawType === "posted-content") item.number = undefined;
  if (m.accessed && typeof m.accessed === "object" && !item.DOI) item.accessed = m.accessed as CslItem["accessed"];
  return { item, warnings };
}

/** DataCite REST API (JSON:API) attributes → CSL. */
export function dataciteToCsl(a: Record<string, unknown>): Partial<CslItem> {
  const titles = arr(a.titles) as { title?: string; titleType?: string }[];
  const main = titles.find((t) => !t.titleType)?.title ?? titles[0]?.title;
  const sub = titles.find((t) => t.titleType === "Subtitle")?.title;
  const types = (a.types ?? {}) as Record<string, string>;
  let type = (types.citeproc && CSL_TYPES.has(types.citeproc) ? types.citeproc : undefined) as CslItem["type"] | undefined;
  const general = (types.resourceTypeGeneral ?? "").toLowerCase();
  const generalMap: Record<string, CslItem["type"]> = {
    dataset: "dataset", software: "software", text: "article", journalarticle: "article-journal", preprint: "article",
    book: "book", bookchapter: "chapter", conferencepaper: "paper-conference", dissertation: "thesis", report: "report",
    audiovisual: "motion_picture", image: "graphic", collection: "collection", standard: "standard", sound: "song",
  };
  type = generalMap[general] ?? type ?? "document";
  const creators = (arr(a.creators) as Record<string, string>[]).map((c): CslName => {
    if (c.familyName) return { family: c.familyName, given: c.givenName || undefined };
    if (c.nameType === "Personal" && c.name?.includes(",")) {
      const [family, given] = c.name.split(",", 2);
      return { family: family.trim(), given: given.trim() || undefined };
    }
    return { literal: c.name };
  });
  const dates = arr(a.dates) as { date?: string; dateType?: string }[];
  const issued = isoDate(dates.find((d) => d.dateType === "Issued")?.date) ?? isoDate(a.publicationYear) ?? isoDate(dates[0]?.date);
  const publisher = typeof a.publisher === "string" ? a.publisher : (a.publisher as { name?: string } | undefined)?.name;
  const container = (a.container ?? {}) as Record<string, string>;
  const descs = arr(a.descriptions) as { description?: string; descriptionType?: string }[];
  const doi = String(a.doi ?? "").toLowerCase();
  const item: Partial<CslItem> = {
    type,
    title: main ? (sub ? `${tidyTitle(main)}: ${tidyTitle(sub)}` : tidyTitle(main)) : undefined,
    author: creators.filter((c) => c.family || c.literal),
    issued,
    publisher: publisher ? stripMarkup(publisher) : undefined,
    "container-title": container.title,
    volume: container.volume,
    issue: container.issue,
    page: container.firstPage ? (container.lastPage ? `${container.firstPage}-${container.lastPage}` : container.firstPage) : undefined,
    version: typeof a.version === "string" ? a.version : undefined,
    DOI: doi || undefined,
    URL: doi ? `https://doi.org/${doi}` : (a.url as string | undefined),
    abstract: descs.find((d) => d.descriptionType === "Abstract")?.description,
    language: typeof a.language === "string" ? a.language : undefined,
  };
  if (general === "preprint") item.genre = "Preprint";
  if (type === "dataset" && types.resourceType && types.resourceType.toLowerCase() !== "dataset") item.genre = types.resourceType;
  return item;
}

function encDoi(doi: string) {
  return doi.split("/").map(encodeURIComponent).join("/");
}

export async function lookupDoi(input: string, opts: { timeoutMs?: number } = {}): Promise<Found | null> {
  const doi = normalizeDoi(input) ?? input.trim().toLowerCase();
  if (!/^10\.\d{4,9}\/\S+$/.test(doi)) return null;
  const timeoutMs = opts.timeoutMs ?? 6000;

  const crossrefP = apiJson<{ message?: Record<string, unknown> }>(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { timeoutMs });
  const cnP = apiJson<Record<string, unknown>>(`https://doi.org/${encDoi(doi)}`, {
    timeoutMs,
    headers: { Accept: "application/vnd.citationstyles.csl+json, application/citeproc+json;q=0.9" },
  });

  const cr = await crossrefP;
  if (cr.ok && cr.data?.message && (cr.data.message.title || cr.data.message.DOI)) {
    const { item, warnings } = crossrefToCsl(cr.data.message);
    if (item.title) {
      cnP.catch(() => {});
      return { item, provider: "Crossref", warnings };
    }
  }
  const cn = await cnP;
  if (cn.ok && cn.data && typeof cn.data === "object" && (cn.data.title || cn.data.DOI)) {
    const src = String(cn.data.source ?? "");
    const { item, warnings } = crossrefToCsl(cn.data);
    if (!item.DOI) {
      item.DOI = doi;
      item.URL = `https://doi.org/${doi}`;
    }
    if (item.title) return { item, provider: src === "Crossref" ? "Crossref" : "DOI registration agency", warnings };
  }
  if (cn.status === 404 && cr.status === 404) {
    // Neither Crossref nor the DOI resolver knows it; DataCite may still (rare).
  }
  const dc = await apiJson<{ data?: { attributes?: Record<string, unknown> } }>(`https://api.datacite.org/dois/${encodeURIComponent(doi)}`, { timeoutMs: Math.min(timeoutMs, 4000) });
  if (dc.ok && dc.data?.data?.attributes) {
    const item = dataciteToCsl(dc.data.data.attributes);
    if (item.title) return { item, provider: "DataCite" };
  }
  return null;
}
