/**
 * lookup(q, kind?) → LookupResponse. Detects what the input is, dispatches to
 * the right provider(s), finalizes every item (id, valid type, cleanItem) and
 * never throws.
 */
import type { CslItem, IdentifierKind, LookupResponse } from "../types";
import { detectIdentifier, normalizeDoi } from "../text/identifiers";
import type { CleanContext } from "../text/clean";
import { lookupDoi, type Found } from "./doi";
import { lookupIsbn, cleanIsbn, validIsbnChecksum } from "./isbn";
import { lookupPubmed } from "./pubmed";
import { lookupArxiv, parseArxivId } from "./arxiv";
import { lookupUrl, urlOnlyItem } from "./url";
import { searchWorks } from "./search";
import { apiJson } from "./fetch";
import { finalize, newId, stripMarkup, withTimeout } from "./util";

export const KINDS: readonly IdentifierKind[] = ["doi", "isbn", "pmid", "pmcid", "arxiv", "url", "issn", "search"];

const MAX_QUERY = 2000;
const OVERALL_TIMEOUT_MS = 9500;

/** Fallback detection for identifier forms the shared detector may not cover. */
export function detect(q: string): { kind: IdentifierKind; value: string } {
  const s = q.trim();
  let id: { kind: IdentifierKind; value: string } = { kind: "search", value: s };
  try {
    id = detectIdentifier(s);
  } catch {
    /* fall through */
  }
  // A publisher URL that merely contains a DOI is better handled as a URL (keeps the page URL, merges page data).
  if (id.kind === "doi" && /^https?:\/\//i.test(s) && !/^https?:\/\/(dx\.)?doi\.org\//i.test(s)) return { kind: "url", value: s };
  if (id.kind !== "search") return id;
  if (/^(?:pmid\s*:?\s*)\d{1,9}$/i.test(s) || /^\d{1,8}$/.test(s)) return { kind: "pmid", value: s.replace(/\D/g, "") };
  if (/^(?:pmcid\s*:?\s*)?pmc\s*\d{3,9}$/i.test(s)) return { kind: "pmcid", value: s.replace(/[^\d]/g, "") };
  const arx = parseArxivId(s);
  if (arx && (/^arxiv/i.test(s) || /^\d{4}\.\d{4,5}(v\d+)?$/.test(s))) return { kind: "arxiv", value: arx };
  if (/^(?:isbn(?:-1[03])?:?\s*)?[\d\s-]{9,17}[\dXx]$/i.test(s) && validIsbnChecksum(cleanIsbn(s))) return { kind: "isbn", value: cleanIsbn(s) };
  if (/^(?:issn:?\s*)?\d{4}-\d{3}[\dXx]$/i.test(s)) return { kind: "issn", value: s.replace(/^issn:?\s*/i, "").toUpperCase() };
  if (/^(?:doi:?\s*)?10\.\d{4,9}\/\S+$/i.test(s)) return { kind: "doi", value: s.replace(/^doi:?\s*/i, "") };
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(s) && !/\s/.test(s)) return { kind: "url", value: s };
  return id;
}

async function lookupIssn(issn: string): Promise<Found | null> {
  const r = await apiJson<{ message?: { title?: string; publisher?: string; ISSN?: string[] } }>(`https://api.crossref.org/journals/${encodeURIComponent(issn)}`, { timeoutMs: 5000 });
  const m = r.data?.message;
  if (!m?.title) return null;
  return { item: { type: "periodical", title: stripMarkup(m.title), publisher: m.publisher, ISSN: issn }, provider: "Crossref" };
}

/* ------------------------------------------------------------------ */
/* Cache (per server instance)                                         */
/* ------------------------------------------------------------------ */

const cache = new Map<string, { at: number; ttl: number; resp: LookupResponse }>();
const CACHE_MAX = 300;
/** Lookups still running, so identical concurrent queries share one set of upstream requests. */
const inflight = new Map<string, Promise<LookupResponse>>();

/** Fresh ids for every shared response so clients never see two items with one id. */
function withFreshIds(resp: LookupResponse): LookupResponse {
  return { ...resp, items: resp.items.map((it) => ({ ...it, id: newId() })) };
}

function cacheGet(key: string): LookupResponse | undefined {
  const e = cache.get(key);
  if (!e) return undefined;
  if (Date.now() - e.at > e.ttl) {
    cache.delete(key);
    return undefined;
  }
  return withFreshIds(e.resp);
}

function cacheSet(key: string, resp: LookupResponse, ttl: number) {
  if (resp.error || !resp.items.length) return;
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), ttl, resp });
}

/* ------------------------------------------------------------------ */

const NOT_FOUND: Record<IdentifierKind, string> = {
  doi: "We couldn't find that DOI. Check it for typos, or try the article's URL or title.",
  isbn: "We couldn't find a book with that ISBN. Check it for typos, or search by title.",
  pmid: "We couldn't find that PubMed ID.",
  pmcid: "We couldn't find that PubMed Central ID.",
  arxiv: "We couldn't find that arXiv paper.",
  issn: "We couldn't find a journal with that ISSN.",
  url: "We couldn't read that link.",
  search: "No matches found. Try adding the author or year, or paste a DOI, ISBN or URL.",
};

function respond(kind: IdentifierKind, found: Found[], extraWarnings: string[] = [], ctxFor?: (f: Found) => CleanContext): LookupResponse {
  const items: CslItem[] = [];
  const providers: string[] = [];
  const warnings = [...extraWarnings];
  for (const f of found) {
    items.push(finalize(f.item, ctxFor ? ctxFor(f) : { url: f.item.URL as string | undefined }));
    providers.push(f.provider);
    for (const w of f.warnings ?? []) if (!warnings.includes(w)) warnings.push(w);
  }
  const resp: LookupResponse = { kind, items, providers };
  if (warnings.length) resp.warnings = warnings;
  return resp;
}

async function lookupId(kind: IdentifierKind, value: string, depth = 0): Promise<LookupResponse> {
  switch (kind) {
    case "doi": {
      const doi = normalizeDoi(value) ?? value.trim();
      const f = await lookupDoi(doi);
      return f ? respond("doi", [f]) : { kind, items: [], error: NOT_FOUND.doi };
    }
    case "isbn": {
      const f = await lookupIsbn(value);
      if (!f && !validIsbnChecksum(cleanIsbn(value))) return { kind, items: [], error: "That ISBN's check digit is wrong; please double-check it." };
      return f ? respond("isbn", [f]) : { kind, items: [], error: NOT_FOUND.isbn };
    }
    case "pmid":
    case "pmcid": {
      const f = await lookupPubmed(kind, value);
      return f ? respond(kind, [f]) : { kind, items: [], error: NOT_FOUND[kind] };
    }
    case "arxiv": {
      let f = await lookupArxiv(value);
      if (!f) {
        const id = parseArxivId(value)?.replace(/v\d+$/, "");
        if (id) {
          const d = await lookupDoi(`10.48550/arXiv.${id}`);
          if (d) f = { ...d, item: { ...d.item, type: "article", genre: "Preprint", publisher: "arXiv", number: `arXiv:${id}`, URL: `https://arxiv.org/abs/${id}` }, provider: "DataCite (arXiv)" };
        }
      }
      return f ? respond("arxiv", [f]) : { kind, items: [], error: NOT_FOUND.arxiv };
    }
    case "issn": {
      const f = await lookupIssn(value);
      return f ? respond("issn", [f]) : { kind, items: [], error: NOT_FOUND.issn };
    }
    case "url": {
      const r = await lookupUrl(value);
      if (r.routed && depth < 1) {
        const inner = await lookupId(r.routed.kind, r.routed.value, depth + 1);
        if (!inner.error) return inner;
        // Fall back to a link-only item rather than failing outright.
        return respond("url", [urlOnlyItem(value.startsWith("http") ? value : `https://${value}`, [inner.error ?? "We couldn't look that up."])]);
      }
      if (r.error) return { kind, items: [], error: r.error };
      if (!r.found) return { kind, items: [], error: NOT_FOUND.url };
      return respond("url", [r.found], [], (f) => ({ url: (f.item.URL as string | undefined) ?? r.url, siteName: r.siteName }));
    }
    case "search":
    default: {
      const { candidates, warnings } = await searchWorks(value);
      if (!candidates.length) return { kind: "search", items: [], warnings: warnings.length ? warnings : undefined, error: NOT_FOUND.search };
      return respond("search", candidates.map((c) => ({ item: c.item, provider: c.provider })), warnings);
    }
  }
}

export async function lookup(q: string, kind?: IdentifierKind | string | null): Promise<LookupResponse> {
  const query = (q ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!query) return { kind: "search", items: [], error: "Enter a URL, DOI, ISBN, PubMed ID, arXiv ID or title." };
  if (query.length > MAX_QUERY) return { kind: "search", items: [], error: `That's too long (max ${MAX_QUERY} characters).` };
  let id: { kind: IdentifierKind; value: string };
  if (kind && (KINDS as readonly string[]).includes(kind)) id = { kind: kind as IdentifierKind, value: query };
  else id = detect(query);

  const key = `${id.kind}:${id.value}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const running = inflight.get(key);
  if (running) return withFreshIds(await running);
  const p = runLookup(id, key);
  inflight.set(key, p);
  try {
    return await p;
  } finally {
    inflight.delete(key);
  }
}

async function runLookup(id: { kind: IdentifierKind; value: string }, key: string): Promise<LookupResponse> {
  try {
    const resp = await withTimeout(lookupId(id.kind, id.value), OVERALL_TIMEOUT_MS, {
      kind: id.kind,
      items: [],
      error: "That took too long. The source may be slow right now; please try again.",
    } as LookupResponse);
    const ttl = id.kind === "url" ? 15 * 60_000 : id.kind === "search" ? 10 * 60_000 : 6 * 3600_000;
    cacheSet(key, resp, ttl);
    return resp;
  } catch (e) {
    console.error("lookup failed", id.kind, e);
    return { kind: id.kind, items: [], error: "Something went wrong looking that up. Please try again." };
  }
}

/** Whether a response for this kind is cacheable for a day at the CDN. */
export function isIdentifierKind(kind: IdentifierKind): boolean {
  return kind !== "url" && kind !== "search";
}
