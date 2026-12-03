/**
 * Free-text search across Crossref, OpenAlex, Open Library and Google Books in
 * parallel, with merged de-duplication and a ranking function that uses title
 * similarity, author/year tokens in the query, metadata completeness and
 * citation counts.
 */
import type { CslItem } from "../types";
import { parseNames } from "../text/names";
import { titleSimilarity } from "../text/dedupe";
import { toTitleCase } from "../text/casing";
import { apiJson } from "./fetch";
import { crossrefToCsl } from "./doi";
import { dateYear, fillMissing, isoDate, stripMarkup, tidyTitle, tokenSimilarity, tokens } from "./util";

export type Candidate = { item: Partial<CslItem>; provider: string; cites?: number; raw?: number };

const CROSSREF_SELECT = "DOI,title,author,editor,issued,container-title,short-container-title,type,publisher,publisher-location,page,volume,issue,ISBN,ISSN,subtitle,published-print,published-online,posted,issn-type,is-referenced-by-count,article-number,event,relation";

async function crossref(q: string, timeoutMs: number): Promise<Candidate[]> {
  const r = await apiJson<{ message?: { items?: Record<string, unknown>[] } }>(
    `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(q)}&rows=8&select=${CROSSREF_SELECT}`,
    { timeoutMs },
  );
  return (r.data?.message?.items ?? []).map((m, i) => ({
    item: crossrefToCsl(m).item,
    provider: "Crossref",
    cites: Number(m["is-referenced-by-count"] ?? 0),
    raw: i,
  }));
}

const OA_TYPES: Record<string, CslItem["type"]> = {
  article: "article-journal", "conference-paper": "paper-conference", "book-chapter": "chapter", book: "book", dissertation: "thesis",
  review: "article-journal", preprint: "article", dataset: "dataset", report: "report", editorial: "article-journal",
  letter: "article-journal", erratum: "article-journal", standard: "standard", "reference-entry": "entry", other: "document",
};

type OAWork = {
  doi?: string; display_name?: string; title?: string; type?: string; publication_year?: number; publication_date?: string; cited_by_count?: number;
  authorships?: { author?: { display_name?: string } }[];
  primary_location?: { source?: { display_name?: string; type?: string; host_organization_name?: string; issn_l?: string } };
  biblio?: { volume?: string; issue?: string; first_page?: string; last_page?: string };
};

async function openAlex(q: string, timeoutMs: number): Promise<Candidate[]> {
  const key = process.env.OPENALEX_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENALEX_API_KEY)}` : "";
  const r = await apiJson<{ results?: OAWork[] }>(
    `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per_page=6&select=doi,display_name,type,publication_year,publication_date,cited_by_count,authorships,primary_location,biblio${key}`,
    { timeoutMs },
  );
  return (r.data?.results ?? []).map((w, i) => {
    const src = w.primary_location?.source;
    let type = OA_TYPES[w.type ?? ""] ?? "article-journal";
    const isArxiv = /arxiv/i.test(src?.display_name ?? "") || /10\.48550\/arxiv/i.test(w.doi ?? "");
    if (type === "article-journal" && src?.type && src.type !== "journal") type = src.type === "conference" ? "paper-conference" : src.type === "repository" ? "article" : type;
    if (isArxiv && type === "article-journal") type = "article";
    let container = src?.display_name ? stripMarkup(src.display_name) : undefined;
    if (container && container === container.toLowerCase()) container = toTitleCase(container);
    const doi = w.doi?.replace(/^https?:\/\/doi\.org\//i, "").toLowerCase();
    const b = w.biblio ?? {};
    const item: Partial<CslItem> = {
      type,
      title: tidyTitle(w.display_name ?? w.title),
      author: parseNames((w.authorships ?? []).map((a) => a.author?.display_name ?? "").filter(Boolean).slice(0, 40)),
      issued: isoDate(w.publication_date) ?? isoDate(w.publication_year),
      DOI: doi,
      URL: doi ? `https://doi.org/${doi}` : undefined,
    };
    if (type === "article" && isArxiv) {
      item.publisher = "arXiv";
      item.genre = "Preprint";
      const id = doi?.match(/arxiv\.(.+)$/)?.[1];
      if (id) {
        item.number = `arXiv:${id}`;
        item.DOI = `10.48550/arXiv.${id}`;
        item.URL = `https://doi.org/10.48550/arXiv.${id}`;
      }
    } else if (type === "book" || type === "thesis" || type === "report") {
      item.publisher = src?.host_organization_name ?? undefined;
    } else if (container) {
      item["container-title"] = container;
      item.volume = b.volume ?? undefined;
      item.issue = b.issue ?? undefined;
      item.page = b.first_page ? (b.last_page && b.last_page !== b.first_page ? `${b.first_page}-${b.last_page}` : b.first_page) : undefined;
    }
    return { item, provider: "OpenAlex", cites: w.cited_by_count ?? 0, raw: i };
  });
}

type OLDoc = { key?: string; title?: string; subtitle?: string; author_name?: string[]; first_publish_year?: number; publisher?: string[]; isbn?: string[]; number_of_pages_median?: number; edition_count?: number };

async function openLibrary(q: string, timeoutMs: number): Promise<Candidate[]> {
  const r = await apiJson<{ docs?: OLDoc[] }>(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=6&fields=key,title,subtitle,author_name,first_publish_year,publisher,isbn,number_of_pages_median,edition_count`,
    { timeoutMs },
  );
  return (r.data?.docs ?? []).map((d, i) => {
    const title = tidyTitle(d.title, { keepPeriod: true });
    const sub = tidyTitle(d.subtitle, { keepPeriod: true });
    const isbn = d.isbn?.find((x) => /^978[01]\d{9}$/.test(x)) ?? d.isbn?.find((x) => /^97[89]\d{10}$/.test(x)) ?? d.isbn?.[0];
    return {
      item: {
        type: "book" as const,
        title: title && sub ? `${title}: ${sub}` : title,
        author: parseNames((d.author_name ?? []).slice(0, 20)),
        issued: d.first_publish_year ? { "date-parts": [[d.first_publish_year]] } : undefined,
        publisher: d.publisher?.[0]?.replace(/^Brand:\s*/i, ""),
        ISBN: isbn,
        "number-of-pages": d.number_of_pages_median ? String(d.number_of_pages_median) : undefined,
      },
      provider: "Open Library",
      cites: Math.min(50, d.edition_count ?? 0) * 20,
      raw: i,
    };
  });
}

type GVol = { volumeInfo?: { title?: string; subtitle?: string; authors?: string[]; publisher?: string; publishedDate?: string; pageCount?: number; industryIdentifiers?: { type: string; identifier: string }[]; printType?: string } };

async function googleBooks(q: string, timeoutMs: number): Promise<Candidate[]> {
  const key = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${encodeURIComponent(process.env.GOOGLE_BOOKS_API_KEY)}` : "";
  const r = await apiJson<{ items?: GVol[] }>(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=6&printType=books${key}`, { timeoutMs });
  return (r.data?.items ?? []).map((v, i) => {
    const g = v.volumeInfo ?? {};
    const title = tidyTitle(g.title, { keepPeriod: true });
    const sub = tidyTitle(g.subtitle, { keepPeriod: true });
    const ids = g.industryIdentifiers ?? [];
    return {
      item: {
        type: "book" as const,
        title: title && sub ? `${title}: ${sub}` : title,
        author: parseNames((g.authors ?? []).slice(0, 20)),
        issued: isoDate(g.publishedDate),
        publisher: g.publisher,
        ISBN: ids.find((x) => x.type === "ISBN_13")?.identifier ?? ids.find((x) => x.type === "ISBN_10")?.identifier,
        "number-of-pages": g.pageCount ? String(g.pageCount) : undefined,
      },
      provider: "Google Books",
      raw: i,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Ranking                                                             */
/* ------------------------------------------------------------------ */

export function looksLikeCitation(q: string): boolean {
  if (q.length < 40) return false;
  if (/\(\s*(1[5-9]|20)\d{2}[a-z]?\s*\)/.test(q)) return true;
  if (/\b(19|20)\d{2}\b/.test(q) && /\d+\s*\(\s*\d+\s*\)|\d+\s*[:,]\s*\d+\s*[-–]\s*\d+|\bpp?\.\s*\d+|\bvol\.|\bdoi\b/i.test(q)) return true;
  const punct = (q.match(/[.,;:]/g) ?? []).length;
  return punct >= 5 && /\b(19|20)\d{2}\b/.test(q);
}

/** Pulls the title out of a pasted reference (quoted MLA/Chicago/IEEE titles, or the sentence after an APA/Harvard year). */
export function citationTitle(q: string): string | null {
  const quoted = q.match(/[“"]([^”"]{8,300}?)[,.]?[”"]/);
  if (quoted) return quoted[1].trim();
  const afterYear = q.match(/\(?\b(?:1[5-9]|20)\d{2}[a-z]?(?:,\s*[A-Z][a-z]+(?:\s+\d{1,2})?)?(?:\)\.?|\.)\s+(.{8,300}?)(?:[.?!](?:\s|$)|$)/);
  if (afterYear) {
    const t = afterYear[1].replace(/\s*\[[^\]]*\]\s*$/, "").trim();
    if (t.split(/\s+/).length >= 2) return t;
  }
  return null;
}

function looksLikeBookQuery(q: string): boolean {
  const t = tokens(q, true);
  return t.length <= 8 && !/\b(19|20)\d{2}\b/.test(q) && !/[,;:()]/.test(q);
}

function completeness(it: Partial<CslItem>): number {
  let s = 0;
  if (it.author?.length) s += 1;
  if (it.issued) s += 1;
  if (it["container-title"] || it.publisher) s += 1;
  if (it.DOI || it.ISBN) s += 1;
  if (it.volume || it.page || it["number-of-pages"]) s += 0.5;
  return s / 4.5;
}

const BAD_TYPES = /^(document|periodical|review)$/;

function scoreCandidate(q: string, c: Candidate, opts: { citationLike: boolean; bookQuery: boolean }): number {
  const it = c.item;
  const title = it.title ?? "";
  if (!title) return -1;
  const qTokens = new Set(tokens(q));
  const tTokens = tokens(title);
  const qYears = (q.match(/\b(1[5-9]\d{2}|20\d{2})\b/g) ?? []).map(Number);
  const year = dateYear(it.issued);
  const families = (it.author ?? []).map((a) => (a.family ?? a.literal ?? "").toLowerCase()).filter(Boolean);
  const familyTokens = new Set(families.flatMap((f) => tokens(f)));
  // Query words the record accounts for: in its title, authors, year, container or publisher.
  const known = new Set([...tTokens, ...familyTokens, ...tokens(String(it["container-title"] ?? "")), ...tokens(String(it.publisher ?? ""))]);
  if (year) known.add(String(year));

  const titleCoverage = tTokens.length ? tTokens.filter((t) => qTokens.has(t)).length / tTokens.length : 0;
  let explained = 0;
  for (const t of qTokens) if (known.has(t)) explained++;
  const queryCoverage = qTokens.size ? explained / qTokens.size : 0;
  const sim = Math.max(tokenSimilarity(q, title), titleSimilarity(q, title));
  let s = 0.4 * titleCoverage + 0.35 * queryCoverage + 0.15 * sim;

  const nq = tokens(q, true).join(" ");
  const nt = tokens(title, true).join(" ");
  if (nq === nt) s += 0.3;
  else if (nt && (nq.startsWith(nt) || nq.endsWith(nt) || nq.includes(` ${nt} `))) s += 0.15;
  else if (nt.startsWith(nq) && nq.length > 8) s += 0.1; // query is the main title, record adds a subtitle

  if ([...familyTokens].some((ft) => qTokens.has(ft))) s += 0.12;
  if (qYears.length && year) {
    const off = Math.min(...qYears.map((y) => Math.abs(y - year)));
    // A pasted reference names its year; reposts and later editions with other years are rarely what was meant.
    s += off === 0 ? 0.1 : opts.citationLike && off > 1 ? -0.35 : -0.08;
  }
  s += 0.1 * completeness(it);
  if (c.cites) s += 0.12 * Math.min(1, Math.log10(1 + c.cites) / 5);
  if (BAD_TYPES.test(String(it.type))) s -= 0.1;
  if (!it.author?.length && !it.editor?.length) s -= 0.05;
  if (/^(correction|erratum|retraction|corrigendum|reply|response|comment)\b/i.test(title) && !/^(correction|erratum|retraction|corrigendum|reply|response|comment)\b/i.test(q)) s -= 0.25;
  if (opts.bookQuery && it.type === "book") s += 0.04;
  if (opts.citationLike && c.provider === "Crossref" && titleCoverage > 0.85) s += 0.1;
  s -= (c.raw ?? 0) * 0.005;
  return s;
}

function dupKey(it: Partial<CslItem>): string {
  const t = tokens(it.title ?? "", true).join(" ");
  const fam = (it.author?.[0]?.family ?? it.author?.[0]?.literal ?? "").toLowerCase();
  return `${t}|${tokens(fam).join(" ")}`;
}

/** Same work, given each record's dupKey. */
function sameWork(a: Partial<CslItem>, b: Partial<CslItem>, keyA: string, keyB: string): boolean {
  if (a.DOI && b.DOI) return a.DOI.toLowerCase() === b.DOI.toLowerCase();
  if (a.ISBN && b.ISBN && a.ISBN === b.ISBN) return true;
  const bookA = a.type === "book";
  if (bookA !== (b.type === "book")) return false;
  const ta = a.title ?? "";
  const tb = b.title ?? "";
  if (!ta || !tb) return false;
  const titleClose = keyA === keyB || tokenSimilarity(ta, tb) >= 0.9;
  if (!titleClose) return false;
  const fa = (a.author?.[0]?.family ?? a.author?.[0]?.literal ?? "").toLowerCase();
  const fb = (b.author?.[0]?.family ?? b.author?.[0]?.literal ?? "").toLowerCase();
  if (fa && fb && !(fa.includes(fb) || fb.includes(fa))) return false;
  const ya = dateYear(a.issued);
  const yb = dateYear(b.issued);
  if (!bookA && ya && yb && Math.abs(ya - yb) > 1) return false;
  return true;
}

function preferForMerge(a: Candidate, b: Candidate): [Candidate, Candidate] {
  // Crossref/OpenAlex records with DOIs are canonical for articles; for books prefer the more complete one.
  const ca = completeness(a.item) + (a.item.DOI ? 0.3 : 0) + (a.provider === "Crossref" ? 0.05 : 0);
  const cb = completeness(b.item) + (b.item.DOI ? 0.3 : 0) + (b.provider === "Crossref" ? 0.05 : 0);
  return ca >= cb ? [a, b] : [b, a];
}

export function rankCandidates(q: string, cands: Candidate[], limit = 8): Candidate[] {
  const citationLike = looksLikeCitation(q);
  const bookQuery = looksLikeBookQuery(q);
  const scored = cands
    .filter((c) => c.item.title)
    .map((c) => ({ c, s: scoreCandidate(q, c, { citationLike, bookQuery }) }))
    .sort((a, b) => b.s - a.s);
  const out: { c: Candidate; key: string; s: number; providers: Set<string> }[] = [];
  for (const x of scored) {
    const key = dupKey(x.c.item);
    const dup = out.find((o) => sameWork(o.c.item, x.c.item, o.key, key));
    if (dup) {
      // Keep the more canonical record's identity and fill its gaps from the other.
      const [keep, other] = preferForMerge(dup.c, x.c);
      dup.c = { item: fillMissing({ ...keep.item }, other.item as Record<string, unknown>), provider: keep.provider, cites: Math.max(keep.cites ?? 0, other.cites ?? 0), raw: Math.min(keep.raw ?? 0, other.raw ?? 0) };
      dup.key = dupKey(dup.c.item);
      dup.providers.add(x.c.provider);
      dup.s = Math.max(dup.s, x.s) + 0.02;
      continue;
    }
    out.push({ c: x.c, key, s: x.s, providers: new Set([x.c.provider]) });
  }
  out.sort((a, b) => b.s - a.s);
  return out.slice(0, limit).map((o) => ({ ...o.c, provider: [...o.providers].join(" + ") }));
}

export async function searchWorks(q: string, opts: { timeoutMs?: number; limit?: number } = {}): Promise<{ candidates: Candidate[]; warnings: string[] }> {
  const timeoutMs = opts.timeoutMs ?? 5000;
  const query = q.trim().slice(0, 300);
  const title = looksLikeCitation(query) ? citationTitle(query) : null;
  const results = await Promise.allSettled([
    crossref(query, timeoutMs),
    openAlex(query, timeoutMs),
    ...(title ? [openAlex(title, timeoutMs), crossref(title, timeoutMs)] : []),
    openLibrary(query, Math.min(timeoutMs, 4500)),
    googleBooks(query, Math.min(timeoutMs, 4000)),
  ]);
  const all: Candidate[] = [];
  let failed = 0;
  for (const r of results) {
    if (r.status === "fulfilled") all.push(...r.value);
    else failed++;
  }
  const warnings: string[] = [];
  if (!all.length) warnings.push(failed ? "Search services didn't respond; try again or enter the details manually." : "No matches found. Try adding the author or year, or paste a DOI/ISBN/URL.");
  return { candidates: rankCandidates(query, all, opts.limit ?? 8), warnings };
}
