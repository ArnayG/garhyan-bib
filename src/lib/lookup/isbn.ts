/**
 * ISBN lookup: Open Library (books API + edition record) and Google Books in
 * parallel, merged field by field; Crossref (academic books) as a fallback.
 */
import type { CslItem, CslName } from "../types";
import { parseNames } from "../text/names";
import { apiJson } from "./fetch";
import { crossrefToCsl, type Found } from "./doi";
import { dateYear, isoDate, stripMarkup, tidyTitle } from "./util";

export function cleanIsbn(s: string): string {
  return s.replace(/^isbn(?:-1[03])?:?\s*/i, "").replace(/[^0-9Xx]/g, "").toUpperCase();
}

export function isbn10to13(isbn10: string): string | undefined {
  const s = cleanIsbn(isbn10);
  if (s.length !== 10) return s.length === 13 ? s : undefined;
  const core = "978" + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
  return core + ((10 - (sum % 10)) % 10);
}

export function isbn13to10(isbn13: string): string | undefined {
  const s = cleanIsbn(isbn13);
  if (s.length !== 13 || !s.startsWith("978")) return undefined;
  const core = s.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(core[i]) * (10 - i);
  const c = (11 - (sum % 11)) % 11;
  return core + (c === 10 ? "X" : String(c));
}

export function validIsbnChecksum(s: string): boolean {
  const x = cleanIsbn(s);
  if (/^\d{9}[\dX]$/.test(x)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (x[i] === "X" ? 10 : Number(x[i])) * (10 - i);
    return sum % 11 === 0;
  }
  if (/^\d{13}$/.test(x)) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(x[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  return false;
}

const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20,
};

/** "Third Edition" → "3", "2nd ed." → "2", "1st" → undefined (first editions aren't cited), "Rev. ed." → "Rev. ed.". */
export function normalizeEdition(raw: unknown): string | undefined {
  if (raw == null) return undefined;
  const s = stripMarkup(String(raw)).replace(/[[\]]/g, "").trim();
  if (!s) return undefined;
  let n: number | undefined;
  const num = s.match(/^(\d{1,3})(?:st|nd|rd|th)?\b/i);
  if (num) n = Number(num[1]);
  else {
    const w = s.toLowerCase().match(/^([a-z]+)\b/);
    if (w && ORDINALS[w[1]]) n = ORDINALS[w[1]];
  }
  if (n !== undefined) return n <= 1 ? undefined : String(n);
  if (/^(edition|ed\.?)$/i.test(s)) return undefined;
  return s.length <= 40 ? s : undefined;
}

function cleanPlace(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s.replace(/[[\]]/g, "").replace(/\s*[:;,]\s*$/, "").trim();
  if (!t || /^(s\.\s?l\.?|place of publication not identified|n\.p\.)$/i.test(t)) return undefined;
  return t;
}

function cleanPublisher(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s.replace(/[[\]]/g, "").replace(/\s*[,;:]\s*$/, "").replace(/^Brand:\s*/i, "").trim();
  if (!t || /^(s\.\s?n\.?|publisher not identified)$/i.test(t)) return undefined;
  return t;
}

function namesFrom(list: string[]): CslName[] | undefined {
  const names = list.map((s) => stripMarkup(s)).filter(Boolean);
  if (!names.length) return undefined;
  try {
    return parseNames(names);
  } catch {
    return names.map((literal) => ({ literal }));
  }
}

type OLData = {
  title?: string; subtitle?: string; authors?: { name?: string; url?: string }[]; publishers?: { name?: string }[];
  publish_places?: { name?: string }[]; publish_date?: string; number_of_pages?: number; url?: string; key?: string;
  identifiers?: Record<string, string[]>; by_statement?: string; notes?: string | { value?: string };
};
type OLEdition = {
  title?: string; subtitle?: string; edition_name?: string; publishers?: string[]; publish_places?: string[]; publish_date?: string;
  number_of_pages?: number; series?: string[]; works?: { key: string }[]; authors?: { key: string }[]; physical_format?: string;
  languages?: { key: string }[]; by_statement?: string; key?: string; full_title?: string; contributions?: string[];
};
type GVolume = {
  volumeInfo?: {
    title?: string; subtitle?: string; authors?: string[]; publisher?: string; publishedDate?: string; pageCount?: number;
    language?: string; industryIdentifiers?: { type: string; identifier: string }[]; description?: string; infoLink?: string; canonicalVolumeLink?: string;
  };
};

const OL_LANG: Record<string, string> = { eng: "en", fre: "fr", fra: "fr", ger: "de", deu: "de", spa: "es", ita: "it", por: "pt", rus: "ru", jpn: "ja", chi: "zh", zho: "zh", dut: "nl", nld: "nl", swe: "sv", pol: "pl", ara: "ar", heb: "he", kor: "ko", tur: "tr", lat: "la", gre: "el", ell: "el" };

async function openLibrary(isbn13: string, isbn10: string | undefined, timeoutMs: number) {
  const keys = [`ISBN:${isbn13}`, ...(isbn10 ? [`ISBN:${isbn10}`] : [])].join(",");
  const [dataRes, edRes] = await Promise.all([
    apiJson<Record<string, OLData>>(`https://openlibrary.org/api/books?bibkeys=${keys}&format=json&jscmd=data`, { timeoutMs }),
    apiJson<OLEdition>(`https://openlibrary.org/isbn/${isbn13}.json`, { timeoutMs }),
  ]);
  const data = dataRes.ok && dataRes.data ? Object.values(dataRes.data)[0] : undefined;
  let edition = edRes.ok ? edRes.data : undefined;
  if (!edition && isbn10) {
    const r = await apiJson<OLEdition>(`https://openlibrary.org/isbn/${isbn10}.json`, { timeoutMs: Math.min(timeoutMs, 3000) });
    if (r.ok) edition = r.data;
  }
  if (!data && !edition) return undefined;
  const followUpMs = Math.min(timeoutMs, 3000);
  let authors = (data?.authors ?? []).map((a) => a.name ?? "").filter(Boolean);
  if (!authors.length && edition) {
    // Resolve author keys from the edition, or else from the work.
    let keysList = (edition.authors ?? []).map((a) => a.key);
    if (!keysList.length && edition.works?.[0]?.key) {
      const w = await apiJson<{ authors?: { author?: { key: string } }[] }>(`https://openlibrary.org${edition.works[0].key}.json`, { timeoutMs: followUpMs });
      keysList = (w.data?.authors ?? []).map((a) => a.author?.key ?? "").filter(Boolean);
    }
    const res = await Promise.all(keysList.slice(0, 8).map((k) => apiJson<{ name?: string; personal_name?: string }>(`https://openlibrary.org${k}.json`, { timeoutMs: followUpMs })));
    authors = res.map((r) => r.data?.name ?? r.data?.personal_name ?? "").filter(Boolean);
  }
  return { data, edition, authors };
}

async function googleBooks(isbn: string, timeoutMs: number): Promise<GVolume | undefined> {
  const key = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${encodeURIComponent(process.env.GOOGLE_BOOKS_API_KEY)}` : "";
  const r = await apiJson<{ items?: GVolume[]; totalItems?: number }>(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}${key}`, { timeoutMs });
  return r.ok ? r.data?.items?.[0] : undefined;
}

async function crossrefBook(isbn: string, timeoutMs: number): Promise<Partial<CslItem> | undefined> {
  const r = await apiJson<{ message?: { items?: Record<string, unknown>[] } }>(`https://api.crossref.org/works?filter=isbn:${isbn}&rows=5`, { timeoutMs });
  const book = r.data?.message?.items?.find((x) => /book|monograph/.test(String(x.type)) && !/chapter|part|section/.test(String(x.type)));
  return book ? crossrefToCsl(book).item : undefined;
}

function sameTitle(a?: string, b?: string) {
  const n = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return !!a && !!b && (n(a) === n(b) || n(a).startsWith(n(b)) || n(b).startsWith(n(a)));
}

export async function lookupIsbn(input: string, opts: { timeoutMs?: number } = {}): Promise<Found | null> {
  const raw = cleanIsbn(input);
  const isbn13 = raw.length === 10 ? isbn10to13(raw) : raw;
  if (!isbn13 || isbn13.length !== 13) return null;
  const isbn10 = raw.length === 10 ? raw : isbn13to10(isbn13);
  const timeoutMs = opts.timeoutMs ?? 6000;

  const [ol, gb, cr] = await Promise.all([
    openLibrary(isbn13, isbn10, timeoutMs).catch(() => undefined),
    googleBooks(isbn13, timeoutMs).catch(() => undefined),
    crossrefBook(isbn13, Math.min(timeoutMs, 5000)).catch(() => undefined),
  ]);
  const g = gb?.volumeInfo;
  const d = ol?.data;
  const e = ol?.edition;
  if (!d && !e && !g) {
    if (cr) return { item: { ...cr, ISBN: isbn13 }, provider: "Crossref" };
    return null;
  }

  const providers: string[] = [];
  if (d || e) providers.push("Open Library");
  if (g) providers.push("Google Books");

  // Title: prefer the source that has a subtitle; Google usually has better casing.
  const olTitle = tidyTitle(d?.title ?? e?.title, { keepPeriod: true });
  const olSub = tidyTitle(d?.subtitle ?? e?.subtitle, { keepPeriod: true });
  const gTitle = tidyTitle(g?.title, { keepPeriod: true });
  const gSub = tidyTitle(g?.subtitle, { keepPeriod: true });
  let title: string | undefined;
  let subtitle: string | undefined;
  if (gTitle && (!olTitle || sameTitle(gTitle, olTitle))) {
    title = gTitle;
    subtitle = gSub ?? olSub;
  } else {
    title = olTitle ?? gTitle;
    subtitle = olTitle ? olSub : gSub;
  }
  if (title && subtitle && !title.toLowerCase().includes(subtitle.toLowerCase())) title = `${title.replace(/[:\s]+$/, "")}: ${subtitle}`;

  const authorNames = ol?.authors?.length ? ol.authors : (g?.authors ?? []);
  let author = namesFrom(authorNames);
  let editor: CslName[] | undefined;
  const by = d?.by_statement ?? e?.by_statement ?? "";
  if (/\bedited by\b|\beditors?\b|\beds?\.\s*$/i.test(by) && author) {
    editor = author;
    author = undefined;
  }
  if (!author && !editor && cr) {
    author = cr.author;
    editor = cr.editor;
  }

  const olDate = isoDate(d?.publish_date ?? e?.publish_date);
  const gDate = isoDate(g?.publishedDate);
  let issued = olDate ?? gDate;
  if (olDate && gDate && dateYear(olDate) === dateYear(gDate) && (gDate["date-parts"]?.[0]?.length ?? 0) > (olDate["date-parts"]?.[0]?.length ?? 0)) issued = gDate;

  const publisher = cleanPublisher(d?.publishers?.[0]?.name ?? e?.publishers?.[0]) ?? cleanPublisher(g?.publisher) ?? cr?.publisher;
  const place = cleanPlace(d?.publish_places?.[0]?.name ?? e?.publish_places?.[0]) ?? cr?.["publisher-place"];
  const pages = d?.number_of_pages ?? e?.number_of_pages ?? g?.pageCount;
  const edition = normalizeEdition(e?.edition_name);
  const lang = g?.language ?? (e?.languages?.[0]?.key ? OL_LANG[e.languages[0].key.replace("/languages/", "")] : undefined);
  const series = e?.series?.[0]?.replace(/\s*;\s*[\dvV.\s]+$/, "").trim();

  const item: Partial<CslItem> = {
    type: "book",
    title,
    author,
    editor,
    issued,
    publisher,
    "publisher-place": place,
    edition,
    "number-of-pages": pages ? String(pages) : undefined,
    "collection-title": series || undefined,
    ISBN: isbn13,
    language: lang,
    DOI: cr?.DOI,
  };
  if (!item.title && cr?.title) item.title = cr.title;
  return { item, provider: providers.join(" + ") || "Crossref" };
}
