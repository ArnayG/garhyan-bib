/**
 * URL lookup: fetch the page safely, extract metadata from every layer a page
 * can carry (Highwire citation_*, JSON-LD, Dublin Core/PRISM, OpenGraph,
 * Twitter cards, generic meta/bylines/<time>/<title>), merge them by per-field
 * priority, pick the item type from weighted signals, and upgrade to DOI/ISBN
 * records when the page identifies one.
 */
import type { CslItem, CslName, CslType } from "../types";
import { parseNames, isOrganization } from "../text/names";
import { titleSimilarity } from "../text/dedupe";
import { normalizeDoi } from "../text/identifiers";
import { apiJson, decodeBody, safeFetch, SafeFetchError, validateUrl } from "./fetch";
import {
  asArray, decodeEntities, jsonLdTypes, ldString, metaAll, metaFirst, parseHtml, resolveRef,
  type HtmlMeta, type JsonLdNode,
} from "./html";
import {
  cleanUrl, dateFromUrl, doiFromUrl, domainArticleType, hostOf, identifierFromUrl, knownSiteName, prettifyDomain,
  registrableDomain, siteHandler, stripSiteFromTitle, titleFromUrl, type RoutedId,
} from "./sites";
import { lookupDoi, type Found } from "./doi";
import { lookupIsbn, validIsbnChecksum, cleanIsbn } from "./isbn";
import { isoDate, stripMarkup, todayDate, tokenSimilarity, withTimeout } from "./util";

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */

const JUNK_AUTHOR = /^(admin|administrator|staff|editor|editors|webmaster|guest|anonymous|unknown|null|undefined|author|team|user|root|contributor|n\/a|none)$/i;

function looksLikeUrl(s: string) {
  return /^(https?:)?\/\//i.test(s) || /^www\./i.test(s) || /\.(com|org|net)\/\S/.test(s);
}

/** Clean a raw byline/author string into one or more name strings. */
export function splitAuthorString(raw: string): string[] {
  let s = decodeEntities(raw).replace(/\s+/g, " ").trim();
  if (!s || looksLikeUrl(s) || s.length > 300) return [];
  s = s.replace(/^(?:written\s+by|posted\s+by|reviewed\s+by|story\s+by|words\s+by|by|author|authors|von|par|por)\s*[:\-–]?\s+/i, "");
  s = s.replace(/\s*[|•·]\s*.*$/, ""); // "Jane Doe | Reuters" → "Jane Doe"
  s = s.replace(/\s+(?:updated|published|posted|last updated|on)\b.*$/i, "");
  s = s.replace(/\s*\b(?:for|at)\s+(?:the\s+)?[A-Z][\w&.\s]+$/, (m) => (m.split(/\s+/).length <= 6 ? "" : m));
  s = s.replace(/\S+@\S+\.\S+/g, "").replace(/@\w+/g, "").replace(/\s*\(\s*\)\s*/g, " ").trim();
  s = s.replace(/[,;\s]+$/, "");
  if (!s) return [];
  // "Smith, John" (one reversed name) vs "John Smith, Jane Doe"
  const commaParts = s.split(/\s*,\s*/);
  let parts: string[];
  if (commaParts.length === 2 && !/\s/.test(commaParts[0]) && commaParts[1].split(/\s+/).length <= 3 && !/\band\b|&/.test(s)) parts = [s];
  else parts = s.split(/\s*(?:,|;|&|\band\b|\bund\b|\bet\b|\by\b|\s\+\s)\s*/i);
  return parts
    .map((p) => p.replace(/^(?:and|by)\s+/i, "").replace(/\s*\b(?:Jr|Sr)\.?$/, (m) => m).trim())
    .filter((p) => p && p.length <= 80 && !JUNK_AUTHOR.test(p) && !/^\d/.test(p) && !looksLikeUrl(p));
}

function toNames(list: string[], siteNames: string[] = []): CslName[] {
  const out: CslName[] = [];
  const seen = new Set<string>();
  const sites = siteNames.map((s) => s.toLowerCase());
  for (const raw of list) {
    for (const p of splitAuthorString(raw)) {
      const key = p.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const words = p.split(/\s+/);
      if (sites.includes(key) || isOrganization(p) || words.length === 1 || words.length > 5 || /\b(news|press|media|staff|times|post|bbc|reuters|associated)\b/i.test(p)) {
        out.push({ literal: p });
      } else {
        try {
          out.push(...parseNames([p]));
        } catch {
          out.push({ literal: p });
        }
      }
    }
    if (out.length >= 30) break;
  }
  return out;
}

/** One name per entry (no splitting): "Van Gulick, Robert", "LeCun, Yann", "WHO". */
function structuredNames(list: string[], siteNames: string[]): CslName[] {
  const out: CslName[] = [];
  for (const raw of list) {
    const p = decodeEntities(raw).replace(/\s+/g, " ").trim();
    if (!p || looksLikeUrl(p) || JUNK_AUTHOR.test(p)) continue;
    if (!p.includes(",")) {
      out.push(...toNames([p], siteNames));
      continue;
    }
    const [family, given] = p.split(/\s*,\s*/, 2);
    if (given && family && family.split(" ").length <= 4) {
      const parsed = (() => {
        try {
          return parseNames([`${given} ${family}`])[0];
        } catch {
          return undefined;
        }
      })();
      out.push(parsed && parsed.family === family ? parsed : { family, given });
    } else out.push({ literal: p });
  }
  return out;
}

/** Validate a byline-derived name list: must look like personal names. */
function plausibleBylineNames(list: string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    for (const p of splitAuthorString(raw)) {
      const words = p.split(/\s+/);
      if (words.length < 2 || words.length > 4) continue;
      if (!words.every((w) => /^(?:[A-ZÀ-ÖØ-Þ][\p{L}'’.-]*|de|da|van|von|der|den|del|la|le|di|du|bin|al|el)$/u.test(w))) continue;
      out.push(p);
    }
    if (out.length) break; // only the first matching byline element
  }
  return out;
}

function ldNames(h: HtmlMeta, v: unknown, siteNames: string[]): CslName[] {
  const out: CslName[] = [];
  for (const x0 of asArray(v)) {
    const x = resolveRef(h, x0);
    if (typeof x === "string") {
      out.push(...toNames([x], siteNames));
      continue;
    }
    if (!x || typeof x !== "object") continue;
    const o = x as JsonLdNode;
    const types = jsonLdTypes(o);
    const name = ldString(o.name);
    const given = ldString(o.givenName);
    const family = ldString(o.familyName);
    if (types.some((t) => /Organization|Corporation|NewsMediaOrganization|GovernmentOrganization|EducationalOrganization/.test(t))) {
      if (name && !looksLikeUrl(name)) out.push({ literal: name });
    } else if (family) {
      out.push({ family, given });
    } else if (name) {
      out.push(...toNames([name], siteNames));
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* JSON-LD main entity                                                 */
/* ------------------------------------------------------------------ */

const LD_TYPE_MAP: Record<string, [CslType | "article*", number]> = {
  NewsArticle: ["article-newspaper", 6], ReportageNewsArticle: ["article-newspaper", 6], AnalysisNewsArticle: ["article-newspaper", 6],
  OpinionNewsArticle: ["article-newspaper", 6], BackgroundNewsArticle: ["article-newspaper", 6], ReviewNewsArticle: ["article-newspaper", 6],
  ScholarlyArticle: ["article-journal", 8], MedicalScholarlyArticle: ["article-journal", 8],
  BlogPosting: ["post-weblog", 6], LiveBlogPosting: ["post-weblog", 5], SocialMediaPosting: ["post", 5], DiscussionForumPosting: ["post", 5],
  Article: ["article*", 3], TechArticle: ["article*", 3], SatiricalArticle: ["article*", 3], AdvertiserContentArticle: ["article*", 3],
  Book: ["book", 7], Audiobook: ["book", 6], Chapter: ["chapter", 7],
  VideoObject: ["motion_picture", 6], Movie: ["motion_picture", 7], Clip: ["motion_picture", 5],
  TVEpisode: ["broadcast", 6], RadioEpisode: ["broadcast", 6], PodcastEpisode: ["broadcast", 6], Episode: ["broadcast", 5],
  Dataset: ["dataset", 7], DataCatalog: ["dataset", 4],
  SoftwareApplication: ["software", 6], SoftwareSourceCode: ["software", 6], WebApplication: ["software", 5], MobileApplication: ["software", 6], VideoGame: ["software", 5],
  Report: ["report", 6], Thesis: ["thesis", 7], MusicRecording: ["song", 5], Legislation: ["legislation", 6],
  Map: ["map", 6], Photograph: ["graphic", 4], Painting: ["graphic", 5], VisualArtwork: ["graphic", 5],
  Course: ["webpage", 2], Recipe: ["webpage", 2], Product: ["webpage", 2], HowTo: ["webpage", 2], FAQPage: ["webpage", 1],
  WebPage: ["webpage", 1], AboutPage: ["webpage", 1], ItemPage: ["webpage", 1], CollectionPage: ["webpage", 1], ProfilePage: ["webpage", 1],
  QAPage: ["webpage", 1], SearchResultsPage: ["webpage", 0], MedicalWebPage: ["webpage", 1],
};

const CONTENT_RANK = (types: string[]): number => {
  let best = -1;
  for (const t of types) {
    const e = LD_TYPE_MAP[t];
    if (!e) continue;
    const rank = /Article|Posting/.test(t) ? 3 : e[0] === "webpage" ? 1 : 2;
    best = Math.max(best, rank);
  }
  return best;
};

function mainLdNode(h: HtmlMeta, pageUrl: string): JsonLdNode | undefined {
  let best: JsonLdNode | undefined;
  let bestScore = -1;
  const path = (() => {
    try {
      return new URL(pageUrl).pathname;
    } catch {
      return "";
    }
  })();
  h.jsonld.forEach((n, i) => {
    const types = jsonLdTypes(n);
    const r = CONTENT_RANK(types);
    if (r < 0) return;
    let score = r * 10 - i * 0.01;
    const u = ldString(n.url) ?? ldString(n["@id"]) ?? ldString((n.mainEntityOfPage as JsonLdNode | undefined)?.["@id"]) ?? ldString(n.mainEntityOfPage);
    if (u && path && path !== "/" && u.includes(path)) score += 5;
    if (n.headline) score += 2;
    if (n.author) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = n;
    }
  });
  return best;
}

/* ------------------------------------------------------------------ */
/* Extraction                                                          */
/* ------------------------------------------------------------------ */

export type PageExtraction = {
  item: Partial<CslItem>;
  siteName: string;
  /** DOI declared in metadata (trusted). */
  metaDoi?: string;
  /** DOI only found as a doi.org link in the body (verify before trusting). */
  bodyDoi?: string;
  isbn?: string;
  /** Winning type and its score, for debugging/tests. */
  typeScores: Record<string, number>;
  /** Whether the page carried any real metadata beyond <title>. */
  rich: boolean;
};

function dcMeta(h: HtmlMeta, ...names: string[]): string | undefined {
  const keys: string[] = [];
  for (const n of names) keys.push(n, n.replace(/\./g, ":"), n.replace(/^dc\./, "dcterms."), n.replace(/^dc\./, "dcterms:"));
  return metaFirst(h, ...keys);
}
function dcMetaAll(h: HtmlMeta, ...names: string[]): string[] {
  const keys: string[] = [];
  for (const n of names) keys.push(n, n.replace(/\./g, ":"), n.replace(/^dc\./, "dcterms."), n.replace(/^dc\./, "dcterms:"));
  return metaAll(h, ...keys);
}

function firstOf<T>(...vals: (T | undefined | null | false | "")[]): T | undefined {
  for (const v of vals) if (v !== undefined && v !== null && v !== false && v !== "") return v as T;
  return undefined;
}

function firstNames(...lists: (CslName[] | undefined)[]): CslName[] | undefined {
  for (const l of lists) if (l && l.length) return l;
  return undefined;
}

function extractDoiValue(s: string | undefined): string | undefined {
  if (!s) return undefined;
  return normalizeDoi(s) ?? s.match(/10\.\d{4,9}\/\S+/)?.[0]?.toLowerCase();
}

function normLang(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s.trim().replace(/_/g, "-");
  const m = t.match(/^([a-zA-Z]{2,3})(?:-([a-zA-Z]{2,4}))?$/);
  if (!m) return undefined;
  return m[2] ? `${m[1].toLowerCase()}-${m[2].length === 2 ? m[2].toUpperCase() : m[2]}` : m[1].toLowerCase();
}

function pageRange(first?: string, last?: string): string | undefined {
  if (!first) return undefined;
  if (last && last !== first) return `${first}-${last}`;
  return first;
}

function isDomainLike(s: string) {
  return /^[\w-]+(\.[\w-]+)+$/.test(s.trim()) && !/\s/.test(s);
}

function pickCanonical(h: HtmlMeta, finalUrl: string): string {
  const cands = [h.canonical, metaFirst(h, "og:url")].filter((x): x is string => !!x);
  let fu: URL;
  try {
    fu = new URL(finalUrl);
  } catch {
    return finalUrl;
  }
  for (const c of cands) {
    try {
      const cu = new URL(c, finalUrl);
      if (cu.protocol !== "http:" && cu.protocol !== "https:") continue;
      if (registrableDomain(cu.hostname) !== registrableDomain(fu.hostname)) continue;
      if ((cu.pathname === "/" || cu.pathname === "") && fu.pathname.length > 1) continue;
      return cleanUrl(cu.href);
    } catch {
      /* ignore */
    }
  }
  return cleanUrl(finalUrl);
}

const ENCYCLOPEDIAS: Record<string, string> = {
  "plato.stanford.edu": "Stanford Encyclopedia of Philosophy",
  "iep.utm.edu": "Internet Encyclopedia of Philosophy",
  "britannica.com": "Encyclopedia Britannica",
  "encyclopedia.com": "Encyclopedia.com",
  "scholarpedia.org": "Scholarpedia",
  "newworldencyclopedia.org": "New World Encyclopedia",
  "worldhistory.org": "World History Encyclopedia",
  "encyclopediaofalabama.org": "Encyclopedia of Alabama",
};

const WEB_TYPES = new Set<CslType>(["webpage", "post-weblog", "article-newspaper", "article-magazine", "post", "motion_picture", "broadcast", "song", "entry-encyclopedia", "entry-dictionary", "graphic"]);

/** Pure: HTML + final URL → merged CSL item. Exported for unit tests. */
export function extractPage(html: string, finalUrl: string): PageExtraction {
  const h = parseHtml(html, finalUrl);
  const host = hostOf(finalUrl);
  const path = (() => {
    try {
      return new URL(finalUrl).pathname;
    } catch {
      return "";
    }
  })();
  const ld = mainLdNode(h, finalUrl);
  const ldTypes = ld ? jsonLdTypes(ld) : [];
  const ldWebsite = h.jsonld.find((n) => jsonLdTypes(n).includes("WebSite"));
  const ldPublisher = ld ? (resolveRef(h, ld.publisher) as JsonLdNode | string | undefined) : undefined;
  const ldPublisherName = typeof ldPublisher === "string" ? ldPublisher : ldString(ldPublisher?.name);

  /* ---- site name ---- */
  const ogSite = metaFirst(h, "og:site_name");
  const siteName =
    ENCYCLOPEDIAS[host] ??
    knownSiteName(host, path) ??
    (ogSite && !isDomainLike(ogSite) ? decodeEntities(ogSite) : undefined) ??
    ldString(ldWebsite?.name) ??
    metaFirst(h, "application-name", "apple-mobile-web-app-title") ??
    (ldPublisherName && ldPublisherName.length < 60 ? ldPublisherName : undefined) ??
    prettifyDomain(host);
  const siteNames = [siteName, ogSite, ldPublisherName].filter((x): x is string => !!x);

  /* ---- Highwire / bepress / eprints ---- */
  const hw = (k: string) => metaFirst(h, `citation_${k}`, `bepress_citation_${k}`);
  const hwTitle = hw("title") ?? metaFirst(h, "eprints.title");
  const hwAuthors = metaAll(h, "citation_author", "bepress_citation_author", "eprints.creators_name");
  const hwAuthorsSemicolon = metaFirst(h, "citation_authors");
  const hwJournal = hw("journal_title");
  const hwConference = hw("conference_title") ?? hw("conference");
  const hwBook = hw("book_title") ?? hw("inbook_title");
  const hwDiss = hw("dissertation_institution");
  const hwReport = hw("technical_report_institution");
  const hwIsbn = hw("isbn");

  /* ---- JSON-LD ---- */
  const ldTitle = ld ? ldString(ld.headline) ?? ldString(ld.name) : undefined;
  const ldAuthors = ld ? ldNames(h, ld.author ?? ld.creator, siteNames) : [];
  const ldDate = ld ? ldString(ld.datePublished) ?? ldString(ld.uploadDate) ?? ldString(ld.dateCreated) : undefined;
  const ldPartOf = ld ? (resolveRef(h, ld.isPartOf) as JsonLdNode | undefined) : undefined;
  let ldPeriodical: string | undefined;
  let ldVolume: string | undefined;
  let ldIssue: string | undefined;
  {
    let node: unknown = ldPartOf;
    for (let i = 0; i < 4 && node && typeof node === "object"; i++) {
      const n = resolveRef(h, node) as JsonLdNode;
      const t = jsonLdTypes(n);
      if (t.includes("PublicationIssue")) ldIssue ??= ldString(n.issueNumber);
      if (t.includes("PublicationVolume")) ldVolume ??= ldString(n.volumeNumber);
      if (t.some((x) => /Periodical|Newspaper|Book|BookSeries|CreativeWorkSeries/.test(x))) ldPeriodical ??= ldString(n.name);
      node = n.isPartOf;
    }
  }
  const ldIsbn = ld ? ldString(ld.isbn) ?? ldString((resolveRef(h, ld.workExample) as JsonLdNode | undefined)?.isbn) : undefined;
  const ldIdentifier = ld ? asArray(ld.identifier).map((x) => ldString(typeof x === "object" && x ? ((x as JsonLdNode).value ?? (x as JsonLdNode)["@value"] ?? (x as JsonLdNode).name) : x)).filter(Boolean) as string[] : [];
  const ldSameAs = ld ? asArray(ld.sameAs).map((x) => ldString(x)).filter(Boolean) as string[] : [];

  /* ---- OpenGraph / Twitter ---- */
  const ogType = (metaFirst(h, "og:type") ?? "").toLowerCase();
  const ogTitle = metaFirst(h, "og:title");
  const twTitle = metaFirst(h, "twitter:title");
  const ogAuthors = metaAll(h, "article:author", "book:author").filter((a) => !looksLikeUrl(a));
  let twWrittenBy: string | undefined;
  for (let i = 1; i <= 4; i++) {
    const label = metaFirst(h, `twitter:label${i}`);
    if (label && /written by|author/i.test(label)) twWrittenBy = metaFirst(h, `twitter:data${i}`);
  }

  /* ---- generic ---- */
  const genericAuthors = metaAll(h, "author", "parsely-author", "sailthru.author", "byl", "article.author", "cxenseparse:author", "dc.creator.personalname", "citation_editor");
  const itempropAuthor = h.itemprops["author"]?.filter((a) => !looksLikeUrl(a)) ?? [];
  const bylineNames = plausibleBylineNames(h.bylines);
  const pdate = metaFirst(h, "pdate", "ptime");
  const genericDate =
    metaFirst(h, "article:published_time", "og:published_time", "article:published", "parsely-pub-date", "sailthru.date", "pubdate", "publishdate", "publish-date", "publish_date", "publication_date", "publication-date", "date", "release_date", "originalpublicationdate", "displaydate", "dc.date.created", "date.created", "datecreated", "cxenseparse:recs:publishtime", "video:release_date", "book:release_date", "music:release_date", "datepublished", "uploaddate", "datecreated") ??
    h.itemprops["datepublished"]?.[0] ??
    h.itemprops["uploaddate"]?.[0] ??
    (pdate && /^\d{8}/.test(pdate) ? `${pdate.slice(0, 4)}-${pdate.slice(4, 6)}-${pdate.slice(6, 8)}` : undefined);

  /* ---- DC / PRISM ---- */
  const dcTitle = dcMeta(h, "dc.title");
  const dcCreators = dcMetaAll(h, "dc.creator", "dc.creator.personalname", "dc.contributor.author");
  const dcDate = dcMeta(h, "dc.date.issued", "dc.issued", "dc.date", "dc.created", "dc.date.created", "dc.available") ?? metaFirst(h, "prism.publicationdate", "prism:publicationdate", "prism.coverdate", "prism:coverdate");
  const dcPublisher = dcMeta(h, "dc.publisher");
  const dcIdentifiers = dcMetaAll(h, "dc.identifier");
  const prism = (k: string) => metaFirst(h, `prism.${k}`, `prism:${k}`);

  /* ---- identifiers ---- */
  const metaDoi = extractDoiValue(
    firstOf(
      hw("doi"),
      prism("doi"),
      dcIdentifiers.find((x) => /(^doi:|doi\.org\/|^10\.\d{4,9}\/)/i.test(x)),
      metaFirst(h, "dc.identifier.doi", "doi", "citation_doi", "eprints.id_number", "rft_id", "og:doi"),
      ldIdentifier.find((x) => /(^doi:|doi\.org\/|^10\.\d{4,9}\/)/i.test(x)),
      ldSameAs.find((x) => /doi\.org\/10\./i.test(x)),
      ld && typeof ld.doi === "string" ? (ld.doi as string) : undefined,
    ),
  );
  const bodyDoi = !metaDoi && h.doiLinks.length === 1 ? h.doiLinks[0] : undefined;
  const isbnRaw = firstOf(hwIsbn, metaFirst(h, "book:isbn", "books:isbn", "isbn"), ldIsbn, dcIdentifiers.find((x) => /isbn/i.test(x)));
  const isbnClean = isbnRaw ? cleanIsbn(isbnRaw.split(/[,;\s]+(?=\d)/)[0]) : undefined;
  const isbn = isbnClean && validIsbnChecksum(isbnClean) ? isbnClean : undefined;

  /* ---- type scoring ---- */
  const scores: Record<string, number> = { webpage: 1 };
  const add = (t: CslType, w: number) => (scores[t] = Math.max(scores[t] ?? 0, w));
  const domainType = domainArticleType(host, path);
  const articleSignal =
    ogType === "article" ||
    ldTypes.some((t) => /Article|Posting/.test(t)) ||
    !!metaFirst(h, "article:published_time") ||
    ((ldAuthors.length > 0 || genericAuthors.length > 0 || bylineNames.length > 0) && !!(ldDate || genericDate));
  if (hwJournal) add("article-journal", 10);
  if (hwConference) add("paper-conference", 10);
  if (hwDiss) add("thesis", 10);
  if (hwReport) add("report", 9);
  if (hwBook && !hwJournal) add("chapter", 9);
  if (hwIsbn && !hwJournal && !hwBook && !hwConference) add("book", 8);
  if (hwTitle && !hwJournal && !hwConference && !hwBook && !hwDiss && !hwReport && !hwIsbn) add("article", metaFirst(h, "citation_pdf_url") ? 3 : 2);
  for (const t of ldTypes) {
    const e = LD_TYPE_MAP[t];
    if (!e) continue;
    const [ct, w] = e;
    if (ct === "article*") add(domainType ?? "webpage", w);
    else add(ct, w);
  }
  if (ogType === "article") add(domainType ?? "webpage", 2);
  else if (ogType.startsWith("video")) add(ogType === "video.episode" ? "broadcast" : "motion_picture", 4);
  else if (ogType === "book" || ogType === "books.book") add("book", 5);
  else if (ogType.startsWith("music.song")) add("song", 4);
  if (domainType && articleSignal) add(domainType, domainType === "post-weblog" ? 5 : 7);
  if (/(^|\.)goodreads\.com$|(^|\.)amazon\./.test(host) && isbn) add("book", 9);
  if (ENCYCLOPEDIAS[host] && path.length > 1) add("entry-encyclopedia", 12);
  if (domainType === "post-weblog" && (scores.post ?? 0) > 0) add("post-weblog", (scores.post ?? 0) + 1);
  let type = Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0] as CslType;
  const hasHighwire = !!(hwTitle && (hwJournal || hwConference || hwBook || hwDiss || hwReport));

  /* ---- title ---- */
  const titleTag = h.title;
  let title = firstOf(
    hwTitle,
    ldTitle && ld && CONTENT_RANK(ldTypes) >= 2 ? ldTitle : undefined,
    ogTitle,
    dcTitle,
    twTitle,
    metaFirst(h, "parsely-title", "sailthru.title", "headline", "title"),
    h.itemprops["headline"]?.[0],
    ldTitle,
    titleTag,
    h.h1,
  );
  if (title) {
    title = stripMarkup(decodeEntities(title));
    if (!hwTitle) title = stripSiteFromTitle(title, siteNames, host);
  }

  /* ---- authors ---- */
  // Highwire puts one author per tag, often "Family, Given" (incl. "Van Gulick, Robert"), so don't split on commas.
  const hwList = hwAuthors.length ? hwAuthors.flatMap((a) => (/;/.test(a) ? a.split(";") : [a])) : hwAuthorsSemicolon ? hwAuthorsSemicolon.split(";") : [];
  const hwNames = hwList.length ? structuredNames(hwList, siteNames) : undefined;
  const author = firstNames(
    hwNames?.map((n) => n),
    ldAuthors,
    dcCreators.length ? toNames(dcCreators, siteNames) : undefined,
    ogAuthors.length ? toNames(ogAuthors, siteNames) : undefined,
    twWrittenBy ? toNames([twWrittenBy], siteNames) : undefined,
    genericAuthors.length ? toNames(genericAuthors, siteNames) : undefined,
    itempropAuthor.length ? toNames(itempropAuthor.slice(0, 1), siteNames) : undefined,
    bylineNames.length ? toNames(bylineNames, siteNames) : undefined,
  );

  /* ---- date ---- */
  const issued = firstOf(
    isoDate(hw("publication_date")),
    isoDate(hw("date")),
    isoDate(hw("cover_date")),
    isoDate(hw("online_date")),
    isoDate(hw("year")),
    isoDate(metaFirst(h, "eprints.date")),
    isoDate(ldDate),
    isoDate(dcDate),
    isoDate(genericDate),
    hasHighwire ? undefined : dateFromUrl(finalUrl),
    isoDate(h.times[0]),
  );

  /* ---- container / publisher ---- */
  const scholarlyContainer = firstOf(hwJournal, prism("publicationname"), hwConference, hwBook, ldPeriodical);
  const publisher = firstOf(hw("publisher"), hwDiss, hwReport, dcPublisher, ldPublisherName, metaFirst(h, "eprints.publisher"));

  const item: Partial<CslItem> = { type, title, author, issued };
  if (WEB_TYPES.has(type)) {
    item["container-title"] = siteName;
    if (type === "article-newspaper" || type === "article-magazine") {
      const section = metaFirst(h, "article:section");
      if (section && section.length < 40) item.section = section;
    }
  } else {
    if (scholarlyContainer && type !== "book" && type !== "thesis" && type !== "report") item["container-title"] = scholarlyContainer;
    if (publisher && !(type === "article-journal" && !hasHighwire && publisher === siteName)) item.publisher = publisher;
    if (type === "article" && !scholarlyContainer && !item.publisher && siteName) item.publisher = siteName;
  }
  if (type === "motion_picture") item.medium = "Video";
  if (type === "article-journal" || type === "paper-conference" || type === "chapter") {
    item.volume = firstOf(hw("volume"), prism("volume"), ldVolume);
    item.issue = firstOf(hw("issue"), prism("number"), prism("issueidentifier"), ldIssue);
    item.page = firstOf(
      pageRange(hw("firstpage"), hw("lastpage")),
      pageRange(prism("startingpage"), prism("endingpage")),
      ld ? ldString(ld.pagination) ?? pageRange(ldString(ld.pageStart), ldString(ld.pageEnd)) : undefined,
    );
    item["container-title-short"] = hw("journal_abbrev");
    item.ISSN = firstOf(hw("issn"), prism("issn"), prism("eissn"));
    item.abstract = firstOf(hw("abstract"), dcMeta(h, "dc.description"));
    if (hwConference) item["event-title"] = hwConference;
  }
  if (type === "report") item.number = hw("technical_report_number");
  if (type === "thesis") item.genre = metaFirst(h, "citation_dissertation_name");
  if (isbn) item.ISBN = isbn;
  if (metaDoi) item.DOI = metaDoi;
  item.language = normLang(firstOf(hw("language"), dcMeta(h, "dc.language"), ld ? ldString(ld.inLanguage) : undefined, h.lang, metaFirst(h, "og:locale")));
  item.URL = pickCanonical(h, finalUrl);
  if (WEB_TYPES.has(type) || type === "article" || type === "software" || type === "dataset" || type === "document") item.accessed = todayDate();

  // A page whose title is just the site name is a homepage.
  if (!item.title || item.title.toLowerCase() === siteName.toLowerCase()) {
    if (!item.title) item.title = titleFromUrl(finalUrl) ?? siteName;
  }
  const rich = !!(hwTitle || ld || ogTitle || dcTitle || author);
  if (!rich && type === "webpage") type = "webpage";
  return { item, siteName, metaDoi, bodyDoi, isbn, typeScores: scores, rich };
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

function pdfString(raw: string): string {
  if (raw.startsWith("<")) {
    const hex = raw.slice(1, -1).replace(/\s+/g, "");
    const bytes = Buffer.from(hex.length % 2 ? hex + "0" : hex, "hex");
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16be(bytes.subarray(2));
    return bytes.toString("latin1");
  }
  let s = raw.slice(1, -1);
  s = s.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_, e: string) => {
    if (/^[0-7]+$/.test(e)) return String.fromCharCode(parseInt(e, 8));
    return ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" } as Record<string, string>)[e] ?? "";
  });
  if (s.charCodeAt(0) === 0xfe && s.charCodeAt(1) === 0xff) return utf16be(Buffer.from(s.slice(2), "latin1"));
  return s;
}

function utf16be(b: Buffer): string {
  let out = "";
  for (let i = 0; i + 1 < b.length; i += 2) out += String.fromCharCode((b[i] << 8) | b[i + 1]);
  return out;
}

export function pdfMetadata(buf: Buffer): { title?: string; author?: string[]; date?: string; doi?: string } {
  const s = buf.toString("latin1");
  const out: { title?: string; author?: string[]; date?: string; doi?: string } = {};
  const xmpStart = s.indexOf("<x:xmpmeta");
  if (xmpStart >= 0) {
    const xmp = Buffer.from(s.slice(xmpStart, s.indexOf("</x:xmpmeta>", xmpStart) + 12 || xmpStart + 20000), "latin1").toString("utf8");
    const li = (tag: string) => {
      const m = xmp.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
      if (!m) return [];
      return [...m[1].matchAll(/<rdf:li\b[^>]*>([\s\S]*?)<\/rdf:li>/gi)].map((x) => decodeEntities(x[1]).trim()).filter(Boolean);
    };
    out.title = li("dc:title")[0];
    const creators = li("dc:creator");
    if (creators.length) out.author = creators;
    out.date = xmp.match(/<(?:xmp:CreateDate|prism:publicationDate|prism:coverDate)>([^<]+)</i)?.[1] ?? xmp.match(/xmp:CreateDate="([^"]+)"/i)?.[1];
    out.doi = xmp.match(/<(?:prism:doi|pdfx:doi|crossmark:DOI)>\s*(10\.[^<\s]+)/i)?.[1] ?? xmp.match(/(?:prism:doi|pdfx:doi)="(10\.[^"]+)"/i)?.[1];
  }
  const strRe = "(\\((?:\\\\[\\s\\S]|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)";
  if (!out.title) {
    const m = s.match(new RegExp(`/Title\\s*${strRe}`));
    if (m) out.title = pdfString(m[1]).trim();
  }
  if (!out.author) {
    const m = s.match(new RegExp(`/Author\\s*${strRe}`));
    if (m) {
      const a = pdfString(m[1]).trim();
      if (a) out.author = a.split(/\s*(?:;|,\s*(?=[A-Z][a-z]+\s+[A-Z])|\band\b)\s*/).filter(Boolean);
    }
  }
  if (!out.date) {
    const m = s.match(/\/CreationDate\s*\(D:(\d{4})(\d{2})?(\d{2})?/);
    if (m) out.date = [m[1], m[2], m[3]].filter(Boolean).join("-");
  }
  if (!out.doi) out.doi = s.slice(0, 200000).match(/\bdoi(?:\.org\/|:\s*)(10\.\d{4,9}\/[^\s"<>()\]]+)/i)?.[1];
  if (out.title && (/^(untitled|microsoft word|powerpoint|document\d*|title)$/i.test(out.title) || /\.(docx?|dvi|tex|pdf|indd|pptx?|qxd)$/i.test(out.title) || out.title.length < 3)) {
    out.title = out.title.replace(/^Microsoft (Word|PowerPoint) - /i, "").replace(/\.(docx?|dvi|tex|pdf|indd|pptx?|qxd)$/i, "");
    if (/^(untitled|document\d*|title)$/i.test(out.title) || out.title.length < 3 || !/\s/.test(out.title)) delete out.title;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Lookup                                                              */
/* ------------------------------------------------------------------ */

export type UrlLookupResult = {
  found: Found | null;
  /** If the URL was really an identifier (doi.org, arxiv.org/abs/...). */
  routed?: RoutedId;
  siteName?: string;
  url?: string;
  error?: string;
};

const BLOCK_MARKERS = /cf-browser-verification|challenge-platform|cf_chl_|Just a moment\.\.\.|Attention Required! \| Cloudflare|captcha-delivery|px-captcha|Access Denied|Request unsuccessful\. Incapsula|perimeterx|datadome|Are you a robot|unusual traffic/i;

export function urlOnlyItem(url: string, warnings: string[]): Found {
  const host = hostOf(url);
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    /* ignore */
  }
  const siteName = knownSiteName(host, path) ?? prettifyDomain(host);
  const type: CslType = (path.length > 1 && domainArticleType(host, path)) || "webpage";
  return {
    item: {
      type,
      title: titleFromUrl(url) ?? siteName,
      "container-title": siteName,
      issued: dateFromUrl(url),
      URL: cleanUrl(url),
      accessed: todayDate(),
    },
    provider: "Link only",
    warnings,
  };
}

function normalizeInputUrl(raw: string): string {
  let s = raw.trim().replace(/^<|>$/g, "");
  if (/^\/\//.test(s)) s = "https:" + s;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
  return s;
}

function titlesAgree(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const s = Math.max(tokenSimilarity(a, b), safeSim(a, b));
  if (s >= 0.6) return true;
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  return la.includes(lb) || lb.includes(la);
}

function safeSim(a: string, b: string) {
  try {
    return titleSimilarity(a, b);
  } catch {
    return 0;
  }
}

/** DOI record wins for scholarly fields; the page supplies URL and anything missing. */
function mergeDoiIntoPage(doi: Found, page: Partial<CslItem>, pageUrl: string): Found {
  const item: Partial<CslItem> = { ...doi.item };
  item.URL = pageUrl;
  for (const k of ["abstract", "language", "ISSN", "container-title-short"] as const) if (!item[k] && page[k]) item[k] = page[k];
  if (!item.author?.length && page.author?.length) item.author = page.author;
  if (!item.issued && page.issued) item.issued = page.issued;
  if (item.type === "article" || item.type === "dataset" || item.type === "software") item.accessed = todayDate();
  return { item, provider: `${doi.provider} + Page metadata`, warnings: doi.warnings };
}

async function doiFromPii(pii: string, timeoutMs: number): Promise<string | undefined> {
  const r = await apiJson<{ message?: { items?: { DOI?: string }[] } }>(`https://api.crossref.org/works?filter=alternative-id:${encodeURIComponent(pii)}&rows=1&select=DOI`, { timeoutMs });
  return r.data?.message?.items?.[0]?.DOI?.toLowerCase();
}

/**
 * Many news sites (NYT, CNN, Reuters, WSJ…) block server requests. Their
 * articles are almost always in the Internet Archive, so read the metadata
 * from the archived copy instead (the citation still uses the original URL).
 */
async function archivedPage(original: string, timeoutMs: number): Promise<Found | null> {
  const t = Math.min(timeoutMs, 4000);
  // Snapshots captured with HTTP 200, newest first (the newest capture is often the site's own block page).
  let stamps: string[] = [];
  try {
    const cdx = await apiJson<string[][]>(
      `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(original)}&filter=statuscode:200&limit=-3&output=json&fl=timestamp`,
      { timeoutMs: t },
    );
    stamps = (cdx.data ?? []).slice(1).map((r) => r[0]).filter((x) => /^\d{14}$/.test(x)).reverse();
  } catch {}
  if (!stamps.length) {
    try {
      const avail = await apiJson<{ archived_snapshots?: { closest?: { available?: boolean; status?: string; timestamp?: string } } }>(
        `https://archive.org/wayback/available?url=${encodeURIComponent(original)}`,
        { timeoutMs: t },
      );
      const snap = avail.data?.archived_snapshots?.closest;
      if (snap?.available && snap.timestamp && (!snap.status || snap.status === "200")) stamps = [snap.timestamp];
    } catch {}
  }
  for (const stamp of stamps.slice(0, 2)) {
    try {
      // "id_" asks for the page exactly as captured, without the archive's toolbar.
      const res = await safeFetch(`https://web.archive.org/web/${stamp}id_/${original}`, { timeoutMs: Math.min(timeoutMs, 6000) });
      if (res.status >= 400) continue;
      const html = decodeBody(res.body, res.contentType);
      if (BLOCK_MARKERS.test(html.slice(0, 30000)) && !/<meta[^>]+(citation_title|og:title)/i.test(html)) continue;
      const ex = extractPage(html, original);
      if (!ex.rich || !ex.item.title) continue;
      const item = { ...ex.item, URL: cleanUrl(original), accessed: todayDate() };
      return {
        item,
        provider: "Page metadata (archived copy)",
        warnings: ["The site blocks automated access, so details were read from the Internet Archive's copy. Check the date if the article was updated."],
      };
    } catch {}
  }
  return null;
}

/** For blocked or unreachable pages: the archived copy if there is one, else what the link itself tells us. */
async function blockedFallback(url: string, warning: string, timeoutMs: number): Promise<UrlLookupResult> {
  const archived = await archivedPage(url, timeoutMs);
  if (archived) return { found: archived, url, siteName: archived.item["container-title"] as string | undefined };
  return { found: urlOnlyItem(url, [warning]), url };
}

export async function lookupUrl(raw: string, opts: { timeoutMs?: number } = {}): Promise<UrlLookupResult> {
  const timeoutMs = opts.timeoutMs ?? 6000;
  const input = normalizeInputUrl(raw);
  let u: URL;
  try {
    u = validateUrl(input);
  } catch (e) {
    return { found: null, error: e instanceof SafeFetchError ? e.message : "That doesn't look like a valid URL." };
  }
  const routed = identifierFromUrl(u);
  if (routed) return { found: null, routed, url: u.href };

  const special = await siteHandler(u, timeoutMs);
  if (special) return { found: special, url: special.item.URL as string | undefined, siteName: special.item["container-title"] as string | undefined };

  // A DOI in the URL path (or an Elsevier PII): start that lookup now, in parallel with the page fetch.
  const urlDoi = doiFromUrl(u);
  const pii = /(^|\.)sciencedirect\.com$/.test(u.hostname) ? u.pathname.match(/\/pii\/(S?[\dX]{15,17})/i)?.[1] : undefined;
  const urlDoiP = urlDoi
    ? lookupDoi(urlDoi, { timeoutMs }).catch(() => null)
    : pii
      ? doiFromPii(pii, timeoutMs).then((d) => (d ? lookupDoi(d, { timeoutMs }) : null)).catch(() => null)
      : Promise.resolve(null);

  let res;
  try {
    res = await safeFetch(u.href, { timeoutMs });
  } catch (e) {
    const doiHit = await urlDoiP;
    if (doiHit) return { found: { ...doiHit, item: { ...doiHit.item, URL: cleanUrl(u.href) } }, url: u.href };
    if (e instanceof SafeFetchError && (e.code === "blocked" || e.code === "invalid_url")) return { found: null, error: e.message };
    const msg = e instanceof SafeFetchError ? e.message : "Couldn't load that page.";
    return blockedFallback(u.href, `${msg} We filled in what we could from the link; please check the title, author and date.`, timeoutMs);
  }

  const finalUrl = res.url;
  const isPdf = res.contentType.includes("application/pdf") || res.body.subarray(0, 5).toString("latin1") === "%PDF-";
  const isHtml = !isPdf && (/html|xml/.test(res.contentType) || (!res.contentType && /^\s*</.test(res.body.subarray(0, 200).toString("latin1"))));

  if (res.status >= 400 || (!isPdf && !isHtml)) {
    const doiHit = await urlDoiP;
    if (doiHit) return { found: mergeDoiIntoPage(doiHit, {}, cleanUrl(finalUrl)), url: finalUrl };
    if (res.status >= 400) {
      const blocked = [401, 403, 429, 503, 999].includes(res.status) || BLOCK_MARKERS.test(res.body.subarray(0, 50000).toString("utf8"));
      const why = blocked
        ? "The site blocked automated access, so we couldn't read the page."
        : res.status === 404 || res.status === 410
          ? "That page wasn't found (404); the link may be broken."
          : `The site returned an error (HTTP ${res.status}).`;
      const warning = `${why} We filled in what we could from the link; please check the title, author and date.`;
      if (blocked || res.status >= 500) return blockedFallback(finalUrl, warning, timeoutMs);
      return { found: urlOnlyItem(finalUrl, [warning]), url: finalUrl };
    }
    // Non-HTML (image, audio, file)
    const f = urlOnlyItem(finalUrl, ["This link isn't a web page; please check the details."]);
    if (/^image\//.test(res.contentType)) f.item.type = "graphic";
    return { found: f, url: finalUrl };
  }

  if (isPdf) {
    const meta = pdfMetadata(res.body);
    const doi = meta.doi ? extractDoiValue(meta.doi) : undefined;
    const doiHit = (await urlDoiP) ?? (doi ? await lookupDoi(doi, { timeoutMs: 4000 }).catch(() => null) : null);
    if (doiHit) return { found: mergeDoiIntoPage(doiHit, {}, cleanUrl(finalUrl)), url: finalUrl };
    const host = hostOf(finalUrl);
    const siteName = knownSiteName(host) ?? prettifyDomain(host);
    const item: Partial<CslItem> = {
      type: "document",
      title: meta.title ?? titleFromUrl(finalUrl) ?? "Untitled PDF",
      author: meta.author?.length ? toNames(meta.author) : undefined,
      issued: isoDate(meta.date),
      publisher: siteName,
      URL: cleanUrl(finalUrl),
      accessed: todayDate(),
    };
    return { found: { item, provider: "PDF metadata", warnings: ["This is a PDF; details were read from the file and may be incomplete."] }, url: finalUrl, siteName };
  }

  const html = decodeBody(res.body, res.contentType);
  const challenge = BLOCK_MARKERS.test(html.slice(0, 30000)) && html.length < 200000 && !/<meta[^>]+(citation_title|og:title)/i.test(html);
  if (challenge) {
    const doiHit = await urlDoiP;
    if (doiHit) return { found: mergeDoiIntoPage(doiHit, {}, cleanUrl(finalUrl)), url: finalUrl };
    return blockedFallback(finalUrl, "The site blocked automated access, so we couldn't read the page. We filled in what we could from the link; please check the title, author and date.", timeoutMs);
  }

  const ex = extractPage(html, finalUrl);
  const pageUrl = ex.item.URL as string;
  const warnings: string[] = [];

  // Upgrade to DOI metadata.
  let doiHit = await urlDoiP;
  if (doiHit && ex.metaDoi && doiHit.item.DOI && doiHit.item.DOI !== ex.metaDoi) doiHit = null;
  if (!doiHit && (ex.metaDoi || ex.bodyDoi)) {
    const d = ex.metaDoi ?? ex.bodyDoi!;
    doiHit = await withTimeout(lookupDoi(d, { timeoutMs: 4500 }), 4500, null);
    if (doiHit && !ex.metaDoi && !titlesAgree(doiHit.item.title, ex.item.title)) doiHit = null;
  }
  if (doiHit?.item.title) return { found: mergeDoiIntoPage(doiHit, ex.item, pageUrl), url: pageUrl, siteName: ex.siteName };

  // Upgrade books to ISBN metadata.
  if (ex.isbn && (ex.item.type === "book" || /goodreads|amazon|books\.google|openlibrary|barnesandnoble|bookshop/.test(hostOf(finalUrl)))) {
    const b = await withTimeout(lookupIsbn(ex.isbn, { timeoutMs: 4000 }), 4500, null);
    if (b?.item.title) return { found: { item: b.item, provider: b.provider, warnings: b.warnings }, url: pageUrl, siteName: ex.siteName };
  }

  if (!ex.rich) warnings.push("This page has little metadata; please check the title, author and date.");
  else if (!ex.item.author?.length && ex.item.type !== "webpage") warnings.push("No author found on the page; add one if the page names an author.");
  if (res.truncated) warnings.push("The page was very large; only the first part was read.");
  return { found: { item: ex.item, provider: "Page metadata", warnings }, url: pageUrl, siteName: ex.siteName };
}
