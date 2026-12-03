/**
 * Identifier detection and normalization: DOI, arXiv, PMID, PMCID, ISBN,
 * ISSN and URLs. Pure string code — runs in the browser and on the server.
 */
import type { Identifier } from "../types";

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function safeDecode(s: string): string {
  let out = s;
  // Decode up to twice (double-encoded links from redirectors are common).
  for (let i = 0; i < 2; i++) {
    if (!/%[0-9a-f]{2}/i.test(out)) break;
    try {
      out = decodeURIComponent(out);
    } catch {
      out = out.replace(/%2F/gi, "/").replace(/%3A/gi, ":").replace(/%3B/gi, ";");
      break;
    }
  }
  return out;
}

function looksLikeUrl(s: string): boolean {
  return /^(https?:\/\/|www\.)/i.test(s) || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\//i.test(s);
}

/** Strip trailing punctuation, keeping balanced brackets that belong to the DOI. */
function stripTrailingPunct(s: string): string {
  let out = s;
  for (;;) {
    const before = out;
    out = out.replace(/[.,;:'"!?>»”’]+$/, "");
    const last = out[out.length - 1];
    const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
    if (last && pairs[last]) {
      const open = pairs[last];
      const opens = out.split(open).length - 1;
      const closes = out.split(last).length - 1;
      if (closes > opens) out = out.slice(0, -1);
    }
    if (out === before) return out;
  }
}

const DOI_PATH_SUFFIX =
  /\/(?:full|abstract|abs|pdf|epdf|pdfdirect|pdfplus|fulltext|full-text|html|xml|meta|summary|references|figures|tables|citedby|cited-by|suppl|supplemental|supplementary|epub|reader|info|metrics|issuetoc|toc|download|view|-\/DCSupplemental)$/i;
const DOI_EXT_SUFFIX = /\.(?:pdf|html?|xml|epub|full|abstract|short|long|supplementary-material|article-info|article-metrics|full-text)$/i;

/** Clean a raw DOI candidate (already starting with "10."). */
function tidyDoi(raw: string, fromUrl: boolean): string {
  let d = raw.trim();
  if (fromUrl) {
    d = d.split(/[?#&]/)[0];
  }
  d = d.replace(/\s.*$/, "");
  d = stripTrailingPunct(d);
  // Repeatedly strip publisher URL suffixes such as /full, /pdf, .pdf, .full.pdf.
  for (let i = 0; i < 6; i++) {
    const before = d;
    d = d.replace(/\/+$/, "");
    if (fromUrl || /\/(full|abstract|pdf|epdf)$/i.test(d)) d = d.replace(DOI_PATH_SUFFIX, "");
    d = d.replace(DOI_EXT_SUFFIX, "");
    d = stripTrailingPunct(d);
    if (d === before) break;
  }
  // bioRxiv/medRxiv: version suffix (v1, v2) is not part of the DOI.
  if (/^10\.1101\/\d{4}\.\d{2}\.\d{2}\.\d+v\d+$/i.test(d)) d = d.replace(/v\d+$/i, "");
  return d;
}

/* ------------------------------------------------------------------ */
/* DOI                                                                 */
/* ------------------------------------------------------------------ */

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"<>]+)/i;

/**
 * Extract a DOI from text or a URL and return it in canonical lowercase form
 * (DOIs are case-insensitive), or undefined.
 */
export function normalizeDoi(s: string): string | undefined {
  if (!s) return undefined;
  let text = s.trim().replace(/[​-‍﻿]/g, "");
  const isUrl = looksLikeUrl(text);
  if (isUrl || /%2F/i.test(text)) text = safeDecode(text);

  // Nature: nature.com/articles/s41586-020-2012-7 → 10.1038/s41586-020-2012-7
  const nat = text.match(/^(?:https?:\/\/)?(?:www\.)?nature\.com\/articles\/([a-z0-9.\-]+?)(?:\.pdf)?(?:[?#/].*)?$/i);
  if (nat) return ("10.1038/" + nat[1]).toLowerCase();

  // Prefer what follows an explicit doi: / doi.org/ marker.
  const marked = text.match(/(?:doi(?:\.org)?\s*[:/]\s*|doi=)(10\.\d{4,9}\/[^\s"<>]+)/i);
  const m = marked ?? text.match(DOI_RE);
  if (!m) return undefined;
  const d = tidyDoi(m[1], isUrl);
  if (!/^10\.\d{4,9}\/\S+$/.test(d)) return undefined;
  return d.toLowerCase();
}

/* ------------------------------------------------------------------ */
/* ISBN / ISSN                                                         */
/* ------------------------------------------------------------------ */

/** Digits (and a final X) of an ISBN string, uppercase X. */
export function normalizeIsbn(s: string): string {
  return s.replace(/^\s*isbn(?:[- ]?1[03])?\s*[:#]?\s*/i, "").replace(/[^0-9xX]/g, "").toUpperCase();
}

function isbn10Check(d9: string): string {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += (10 - i) * Number(d9[i]);
  const c = (11 - (sum % 11)) % 11;
  return c === 10 ? "X" : String(c);
}

function isbn13Check(d12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += (i % 2 ? 3 : 1) * Number(d12[i]);
  return String((10 - (sum % 10)) % 10);
}

/** True for a checksum-valid ISBN-10 or ISBN-13 (hyphens, spaces and an "ISBN" prefix allowed). */
export function validIsbn(s: string): boolean {
  if (!s) return false;
  const raw = s.replace(/^\s*isbn(?:[- ]?1[03])?\s*[:#]?\s*/i, "");
  if (!/^[0-9xX][0-9xX\s\-‐‑–]*$/.test(raw.trim())) return false;
  const d = normalizeIsbn(raw);
  if (/^\d{9}[\dX]$/.test(d)) return isbn10Check(d.slice(0, 9)) === d[9];
  if (/^97[89]\d{10}$/.test(d)) return isbn13Check(d.slice(0, 12)) === d[12];
  return false;
}

/** ISBN-10 → ISBN-13 (978 prefix). Returns the cleaned input unchanged if it is not a 10-digit ISBN. */
export function isbn10to13(isbn10: string): string {
  const d = normalizeIsbn(isbn10);
  if (!/^\d{9}[\dX]$/.test(d)) return d;
  const base = "978" + d.slice(0, 9);
  return base + isbn13Check(base);
}

/** ISBN-13 → ISBN-10. Only 978-prefixed ISBNs have an ISBN-10; others return undefined. */
export function isbn13to10(isbn13: string): string | undefined {
  const d = normalizeIsbn(isbn13);
  if (/^\d{9}[\dX]$/.test(d)) return d;
  if (!/^978\d{10}$/.test(d)) return undefined;
  const base = d.slice(3, 12);
  return base + isbn10Check(base);
}

/** Canonical ISBN-13 for comparisons, or undefined if invalid. */
export function toIsbn13(s: string): string | undefined {
  if (!validIsbn(s)) return undefined;
  const d = normalizeIsbn(s);
  return d.length === 10 ? isbn10to13(d) : d;
}

/** True for a checksum-valid ISSN ("0028-0836", "ISSN 1476-4687"). */
export function validIssn(s: string): boolean {
  const d = s.replace(/^\s*e?-?issn\s*[:#]?\s*/i, "").replace(/[\s\-‐–]/g, "").toUpperCase();
  if (!/^\d{7}[\dX]$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += (8 - i) * Number(d[i]);
  const c = (11 - (sum % 11)) % 11;
  return (c === 10 ? "X" : String(c)) === d[7];
}

function formatIssn(s: string): string {
  const d = s.replace(/[^0-9xX]/g, "").toUpperCase();
  return d.slice(0, 4) + "-" + d.slice(4);
}

/* ------------------------------------------------------------------ */
/* URL                                                                 */
/* ------------------------------------------------------------------ */

const COMMON_TLDS = new Set(
  ("com org net edu gov mil int io co uk us ca au nz de fr es it nl be ch at se no dk fi ie pl pt cz ru jp cn kr in br mx ar za " +
    "info biz news blog app dev ai me tv fm ly gl so to eu asia online site tech xyz media press science health museum ac")
    .split(" "),
);

function hasScheme(s: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
}

/** True if the (trimmed, space-free) string looks like a web address with or without scheme. */
export function looksLikeWebAddress(s: string): boolean {
  const q = s.trim();
  if (/\s/.test(q)) return false;
  if (/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(q)) return true;
  if (/^www\.[a-z0-9-]+\.[a-z0-9.-]+/i.test(q)) return true;
  const m = q.match(/^([a-z0-9-]+(?:\.[a-z0-9-]+)*)\.([a-z]{2,24})(:\d+)?([/?#].*)?$/i);
  if (!m) return false;
  if (/@/.test(q)) return false;
  const tld = m[2].toLowerCase();
  if (m[4] && m[4].length > 1) return true;
  return COMMON_TLDS.has(tld);
}

const TRACKING_PARAMS = new Set(
  [
    "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "twclid", "ttclid", "li_fat_id",
    "mc_cid", "mc_eid", "_ga", "_gl", "_hsenc", "_hsmi", "hsctatracking", "mkt_tok", "igshid", "igsh", "si",
    "ref_src", "ref_url", "cmpid", "cmp", "ocid", "smid", "smtyp", "sr_share", "ito", "s_cid", "wt.mc_id",
    "__twitter_impression", "oly_enc_id", "oly_anon_id", "vero_id", "vero_conv", "spm", "share", "sh", "rss",
    "utm", "at_medium", "at_campaign", "at_custom1", "at_custom2", "at_custom3", "at_custom4", "ns_mchannel",
    "ns_source", "ns_campaign", "ns_linkname", "ns_fee", "icid", "intcmp", "int_source", "xtor", "guccounter",
    "guce_referrer", "guce_referrer_sig", "algo_clicked", "algo_expid", "trk", "trkcampaign", "sc_cid",
    "outputtype", "amp", "amp_js_v", "usqp", "ved", "ei", "cvid", "form", "ga_source", "ga_medium", "ga_campaign",
  ],
);

function isTrackingParam(key: string): boolean {
  const k = key.toLowerCase();
  return k.startsWith("utm_") || k.startsWith("pk_") || k.startsWith("mtm_") || k.startsWith("hsa_") || TRACKING_PARAMS.has(k);
}

export type NormalizeUrlOptions = {
  /**
   * Aggressive canonicalization for duplicate detection: http→https, drop "www.",
   * sort query params, drop trailing slash and index.html. Not meant for display.
   */
  forCompare?: boolean;
};

/**
 * Clean a URL for citing / comparing: adds https:// when the scheme is missing,
 * lowercases the host, strips tracking parameters (utm_*, fbclid, gclid, …),
 * the fragment, default ports, and resolves AMP variants to the canonical page.
 * Returns the input trimmed if it cannot be parsed.
 */
export function normalizeUrl(url: string, opts: NormalizeUrlOptions = {}): string {
  let s = (url ?? "").trim().replace(/^<|>$/g, "");
  if (!s) return s;
  if (!hasScheme(s)) {
    if (s.startsWith("//")) s = "https:" + s;
    else if (looksLikeWebAddress(s)) s = "https://" + s;
    else return s;
  }
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return s;
  }
  if (!/^https?:$/.test(u.protocol)) return u.toString();

  // Google AMP cache / viewer: www.google.com/amp/s/www.example.com/path
  const gamp = u.hostname.match(/(^|\.)google\.[a-z.]+$/) && u.pathname.match(/^\/amp\/(s\/)?(.+)$/);
  if (gamp) {
    try {
      return normalizeUrl((gamp[1] ? "https://" : "http://") + gamp[2] + u.search, opts);
    } catch {
      /* fall through */
    }
  }
  // AMP project cache: www-example-com.cdn.ampproject.org/c/s/www.example.com/path
  if (/\.cdn\.ampproject\.org$/i.test(u.hostname)) {
    const m = u.pathname.match(/^\/[cvi]\/(s\/)?(.+)$/);
    if (m) return normalizeUrl((m[1] ? "https://" : "http://") + m[2] + u.search, opts);
  }

  u.hash = "";
  let host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("amp.") && host.split(".").length > 2) host = host.slice(4);
  if (/^m\.[a-z0-9-]+\.[a-z.]+$/.test(host) && /(wikipedia|wiktionary|wikimedia)\.org$/.test(host)) host = host.slice(2);
  if (/^[a-z]{2,3}\.m\.(wikipedia|wiktionary|wikibooks|wikiquote|wikisource)\.org$/.test(host)) host = host.replace(".m.", ".");
  if (opts.forCompare) host = host.replace(/^www\./, "");
  u.hostname = host;
  if ((u.protocol === "https:" && u.port === "443") || (u.protocol === "http:" && u.port === "80")) u.port = "";
  if (opts.forCompare) u.protocol = "https:";

  // AMP paths: /amp, /amp/, /article.amp, /article.amp.html, /amp/article
  let path = u.pathname;
  path = path.replace(/\/amp\/?$/i, "/").replace(/\.amp(\.html?)?$/i, (_m, ext) => ext ?? "");
  path = path.replace(/^\/amp\/(?=.)/i, "/").replace(/\/amp\/(?=[^/]+$)/i, "/");
  if (opts.forCompare) {
    path = path.replace(/\/(index|default)\.(html?|php|aspx?)$/i, "/");
    if (path.length > 1) path = path.replace(/\/+$/, "");
    try {
      path = decodeURI(path);
    } catch {
      /* keep */
    }
  } else if (path.length > 1 && /\/{2,}$/.test(path)) {
    path = path.replace(/\/{2,}$/, "/");
  }
  u.pathname = path || "/";

  const kept: [string, string][] = [];
  u.searchParams.forEach((v, k) => {
    if (!isTrackingParam(k)) kept.push([k, v]);
  });
  if (opts.forCompare) kept.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
  const qs = kept.map(([k, v]) => encodeURIComponent(k) + (v === "" ? "" : "=" + encodeURIComponent(v))).join("&");
  // Only rebuild the query if something changed, to keep the publisher's exact encoding.
  const originalCount = Array.from(u.searchParams.keys()).length;
  if (kept.length !== originalCount || opts.forCompare) u.search = qs ? "?" + qs : "";
  let out = u.toString();
  if (out.endsWith("?")) out = out.slice(0, -1);
  if (opts.forCompare && out.endsWith("/") && u.pathname === "/" && !u.search) out = out.slice(0, -1);
  return out;
}

/* ------------------------------------------------------------------ */
/* arXiv / PubMed                                                      */
/* ------------------------------------------------------------------ */

const OLD_ARXIV_ARCHIVES =
  "astro-ph|cond-mat|gr-qc|hep-ex|hep-lat|hep-ph|hep-th|math-ph|nlin|nucl-ex|nucl-th|physics|quant-ph|math|cs|q-bio|q-fin|stat|eess|econ|" +
  "acc-phys|adap-org|alg-geom|ao-sci|atom-ph|bayes-an|chao-dyn|chem-ph|cmp-lg|comp-gas|dg-ga|funct-an|mtrl-th|patt-sol|plasm-ph|q-alg|solv-int|supr-con";
const NEW_ARXIV = /(?<![\d.])(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5})(v\d+)?(?![\d])/;
const OLD_ARXIV = new RegExp(`\\b((?:${OLD_ARXIV_ARCHIVES})(?:\\.[A-Z]{2})?\\/\\d{2}(?:0[1-9]|1[0-2])\\d{3})(v\\d+)?\\b`, "i");

/** Extract an arXiv identifier ("2101.00001v2", "hep-th/9901001") if the input clearly is one. */
export function normalizeArxiv(s: string): string | undefined {
  const q = s.trim();
  const url = q.match(/^(?:https?:\/\/)?(?:www\.|export\.|browse\.)?arxiv\.org\/(?:abs|pdf|html|format|ps)\/(.+)$/i);
  const prefixed = q.match(/^arxiv\s*[:/]?\s*(.+)$/i);
  const doi = q.match(/10\.48550\/arxiv\.(.+)$/i);
  const body = url?.[1] ?? prefixed?.[1] ?? doi?.[1];
  const target = body ?? q;
  const n = target.match(NEW_ARXIV);
  const o = target.match(OLD_ARXIV);
  if (body) {
    if (n) return n[1] + (n[2] ?? "");
    if (o) return o[1] + (o[2] ?? "");
    return undefined;
  }
  // Bare ids: the whole input must be the id.
  const bareNew = q.match(/^(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5})(v\d+)?$/);
  if (bareNew) return bareNew[1] + (bareNew[2] ?? "");
  const bareOld = q.match(new RegExp(`^((?:${OLD_ARXIV_ARCHIVES})(?:\\.[A-Z]{2})?\\/\\d{2}(?:0[1-9]|1[0-2])\\d{3})(v\\d+)?$`, "i"));
  if (bareOld) return bareOld[1] + (bareOld[2] ?? "");
  return undefined;
}

function detectPmcid(q: string): string | undefined {
  const m =
    q.match(/^(?:pmcid\s*[:#]?\s*)?PMC\s?(\d{4,9})$/i) ??
    q.match(/(?:ncbi\.nlm\.nih\.gov\/pmc\/articles|pmc\.ncbi\.nlm\.nih\.gov\/articles|europepmc\.org\/(?:article\/PMC|abstract\/PMC|articles))\/(?:PMC)?(\d{4,9})/i) ??
    q.match(/^pmcid\s*[:#]?\s*(\d{4,9})$/i);
  return m ? "PMC" + m[1] : undefined;
}

function detectPmid(q: string): string | undefined {
  const m =
    q.match(/^pmid\s*[:#]?\s*(\d{1,8})$/i) ??
    q.match(/^(?:https?:\/\/)?(?:www\.)?pubmed\.ncbi\.nlm\.nih\.gov\/(\d{1,8})\/?(?:[?#].*)?$/i) ??
    q.match(/^(?:https?:\/\/)?(?:www\.)?ncbi\.nlm\.nih\.gov\/(?:pubmed|m\/pubmed)\/(\d{1,8})\/?(?:[?#].*)?$/i) ??
    q.match(/^(?:https?:\/\/)?(?:www\.)?europepmc\.org\/(?:article|abstract)\/MED\/(\d{1,8})\/?(?:[?#].*)?$/i) ??
    q.match(/^pubmed\s*(?:id)?\s*[:#]?\s*(\d{1,8})$/i);
  return m ? String(Number(m[1])) : undefined;
}

/** ISBN embedded in a bookseller / catalogue URL. */
function isbnFromUrl(q: string): string | undefined {
  if (!looksLikeWebAddress(q)) return undefined;
  const candidates: string[] = [];
  const patterns = [
    /amazon\.[a-z.]+\/(?:[^/]+\/)?(?:dp|gp\/product|exec\/obidos\/ASIN|gp\/aw\/d|o\/ASIN)\/([0-9X]{10})/i,
    /goodreads\.com\/book\/isbn\/([0-9X-]{10,17})/i,
    /openlibrary\.org\/isbn\/([0-9X-]{10,17})/i,
    /[?&](?:isbn|vid=ISBN)[=:]?([0-9X-]{10,17})/i,
    /\/isbn\/([0-9X-]{10,17})/i,
    /(?:barnesandnoble\.com|bookshop\.org|abebooks\.[a-z.]+|waterstones\.com|booksamillion\.com|bookdepository\.com|thriftbooks\.com|powells\.com|worldcat\.org|books\.google\.[a-z.]+|play\.google\.com)\/.*?(97[89]\d{10})/i,
    /(?:barnesandnoble\.com|bookshop\.org|abebooks\.[a-z.]+|powells\.com|ean=)(?:.*?)(97[89]\d{10})/i,
  ];
  for (const re of patterns) {
    const m = q.match(re);
    if (m) candidates.push(m[1]);
  }
  for (const c of candidates) if (validIsbn(c)) return normalizeIsbn(c);
  return undefined;
}

/* ------------------------------------------------------------------ */
/* detection                                                           */
/* ------------------------------------------------------------------ */

/**
 * Classify what the user typed or pasted. Priority: DOI, arXiv, PMCID, PMID,
 * ISBN, ISSN, URL; anything else is a free-text search.
 */
export function detectIdentifier(input: string): Identifier {
  const q = (input ?? "").trim().replace(/[​-‍﻿]/g, "").replace(/\s+/g, " ");
  if (!q) return { kind: "search", value: "" };
  const isUrlish = looksLikeWebAddress(q);
  const shortish = q.length < 300;

  // DOI: bare, prefixed, doi.org links, or embedded in a publisher URL.
  // In free text only accept it when the input is essentially just the DOI.
  if (shortish) {
    const doi = normalizeDoi(q);
    if (doi) {
      const arx = doi.match(/^10\.48550\/arxiv\.(.+)$/i);
      if (arx) return { kind: "arxiv", value: normalizeArxiv(arx[1]) ?? arx[1] };
      if (isUrlish || /^(?:doi\s*[:]?\s*|https?:\/\/)?(?:dx\.)?(?:doi\.org\/)?10\.\d{4,9}\//i.test(q) || q.split(" ").length <= 3) {
        return { kind: "doi", value: doi };
      }
    }
  }

  const arxiv = normalizeArxiv(q);
  if (arxiv) return { kind: "arxiv", value: arxiv };

  const pmcid = detectPmcid(q);
  if (pmcid) return { kind: "pmcid", value: pmcid };

  const pmid = detectPmid(q);
  if (pmid) return { kind: "pmid", value: pmid };

  if (validIsbn(q)) return { kind: "isbn", value: normalizeIsbn(q) };

  const issn = q.match(/^(?:e?-?issn\s*[:#]?\s*)?(\d{4}[-‐–\s]?\d{3}[\dxX])$/i);
  if (issn && validIssn(issn[1]) && (/issn/i.test(q) || /[-‐–]/.test(issn[1]))) {
    return { kind: "issn", value: formatIssn(issn[1]) };
  }

  if (isUrlish) {
    const isbn = isbnFromUrl(q);
    if (isbn) return { kind: "isbn", value: isbn };
    return { kind: "url", value: normalizeUrl(q) };
  }

  return { kind: "search", value: q };
}
