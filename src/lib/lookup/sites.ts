/**
 * Site knowledge: domain lists (news / magazine / blog), canonical site names,
 * URL helpers, and special handlers for sites with better APIs than their HTML
 * (YouTube, Vimeo, Wikipedia, GitHub, X/Twitter).
 */
import type { CslItem, CslType } from "../types";
import { parseNames } from "../text/names";
import { toTitleCase } from "../text/casing";
import { apiJson, safeFetch, decodeBody } from "./fetch";
import type { Found } from "./doi";
import { decodeEntities, htmlToText } from "./html";
import { isoDate, todayDate } from "./util";

/* ------------------------------------------------------------------ */
/* Domains                                                             */
/* ------------------------------------------------------------------ */

const TWO_LEVEL_SUFFIXES = /\.(co|com|org|net|ac|gov|edu|govt|nic|or|ne|go|gob|gouv|mil|sch|ltd|plc|me|nhs|police)\.[a-z]{2}$/;

/** "www.news.bbc.co.uk" → "bbc.co.uk" (approximate eTLD+1 without a PSL). */
export function registrableDomain(host: string): string {
  const h = host.toLowerCase().replace(/^www\d?\./, "").replace(/\.$/, "");
  const parts = h.split(".");
  if (parts.length <= 2) return h;
  const keep = TWO_LEVEL_SUFFIXES.test(h) ? 3 : 2;
  return parts.slice(-keep).join(".");
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\d?\./, "");
  } catch {
    return "";
  }
}

/** True if host equals or is a subdomain of any domain in the list. */
export function hostIn(host: string, list: ReadonlySet<string> | string[]): boolean {
  const h = host.toLowerCase().replace(/^www\d?\./, "");
  const arr = Array.isArray(list) ? list : [...list];
  return arr.some((d) => h === d || h.endsWith("." + d));
}

export const NEWS_DOMAINS = new Set([
  "nytimes.com", "washingtonpost.com", "theguardian.com", "guardian.co.uk", "bbc.com", "bbc.co.uk", "cnn.com", "reuters.com",
  "apnews.com", "wsj.com", "usatoday.com", "latimes.com", "chicagotribune.com", "bostonglobe.com", "nypost.com", "nbcnews.com",
  "cbsnews.com", "abcnews.go.com", "abcnews.com", "foxnews.com", "npr.org", "politico.com", "politico.eu", "axios.com", "bloomberg.com", "ft.com",
  "independent.co.uk", "telegraph.co.uk", "thetimes.co.uk", "thetimes.com", "dailymail.co.uk", "mirror.co.uk", "theguardian.co.uk", "standard.co.uk",
  "aljazeera.com", "dw.com", "france24.com", "lemonde.fr", "lefigaro.fr", "spiegel.de", "zeit.de", "faz.net", "sueddeutsche.de", "elpais.com",
  "elmundo.es", "corriere.it", "repubblica.it", "theglobeandmail.com", "cbc.ca", "thestar.com", "nationalpost.com", "abc.net.au",
  "smh.com.au", "theage.com.au", "news.com.au", "nzherald.co.nz", "stuff.co.nz", "hindustantimes.com", "indiatimes.com", "thehindu.com",
  "indianexpress.com", "ndtv.com", "scmp.com", "japantimes.co.jp", "straitstimes.com", "sfchronicle.com", "seattletimes.com",
  "miamiherald.com", "denverpost.com", "startribune.com", "dallasnews.com", "houstonchronicle.com", "nydailynews.com", "thehill.com",
  "cnbc.com", "marketwatch.com", "businessinsider.com", "huffpost.com", "news.yahoo.com", "euronews.com", "irishtimes.com",
  "news.sky.com", "pbs.org", "csmonitor.com", "baltimoresun.com", "philly.com", "inquirer.com", "ajc.com", "azcentral.com",
  "tampabay.com", "oregonlive.com", "sacbee.com", "theatlantic.com.au", "economictimes.indiatimes.com", "aljazeera.net",
  "haaretz.com", "timesofisrael.com", "jpost.com", "koreaherald.com", "koreatimes.co.kr", "bangkokpost.com", "dawn.com",
  "theconversation.com", "vice.com", "newsweek.com", "semafor.com", "theinformation.com", "propublica.org", "the-independent.com",
]);

export const MAGAZINE_DOMAINS = new Set([
  "theatlantic.com", "newyorker.com", "wired.com", "time.com", "economist.com", "nationalgeographic.com", "scientificamerican.com",
  "smithsonianmag.com", "vanityfair.com", "vogue.com", "rollingstone.com", "forbes.com", "fortune.com", "harpers.org",
  "newrepublic.com", "thenation.com", "motherjones.com", "slate.com", "salon.com", "vox.com", "theverge.com", "arstechnica.com",
  "technologyreview.com", "popsci.com", "psychologytoday.com", "hbr.org", "nymag.com", "esquire.com", "gq.com", "people.com",
  "variety.com", "hollywoodreporter.com", "spectator.co.uk", "newstatesman.com", "newscientist.com", "discovermagazine.com",
  "quantamagazine.org", "foreignaffairs.com", "foreignpolicy.com", "reason.com", "nationalreview.com", "thecut.com", "vulture.com",
  "pitchfork.com", "fastcompany.com", "inc.com", "entrepreneur.com", "bloomberg.com/businessweek", "theweek.com", "usnews.com",
  "smithsonian.com", "atlasobscura.com", "aeon.co", "nautil.us", "lrb.co.uk", "nybooks.com", "the-tls.co.uk", "prospectmagazine.co.uk",
  "elle.com", "cosmopolitan.com", "menshealth.com", "womenshealthmag.com", "outsideonline.com", "billboard.com", "ew.com", "nme.com",
  "teenvogue.com", "allure.com", "bonappetit.com", "architecturaldigest.com", "cntraveler.com", "popularmechanics.com", "sciencenews.org",
  "livescience.com", "space.com", "theringer.com", "polygon.com", "kotaku.com", "pcmag.com", "pcworld.com", "macworld.com", "engadget.com",
  "techcrunch.com", "zdnet.com", "cnet.com", "gizmodo.com", "mashable.com", "thedailybeast.com", "jacobin.com", "commonwealmagazine.org",
]);

export const BLOG_DOMAINS = new Set([
  "medium.com", "substack.com", "wordpress.com", "blogspot.com", "blogger.com", "tumblr.com", "ghost.io", "hashnode.dev",
  "dev.to", "svbtle.com", "typepad.com", "livejournal.com", "wixsite.com", "weebly.com", "beehiiv.com", "mataroa.blog", "bearblog.dev",
  "write.as", "posthaven.com", "blog.google", "hubspot.com/blog",
]);

/** Canonical names for sites whose og:site_name is missing or unhelpful. */
export const SITE_NAMES: Record<string, string> = {
  "nytimes.com": "The New York Times", "washingtonpost.com": "The Washington Post", "theguardian.com": "The Guardian",
  "bbc.com": "BBC News", "bbc.co.uk": "BBC News", "cnn.com": "CNN", "reuters.com": "Reuters", "apnews.com": "AP News",
  "wsj.com": "The Wall Street Journal", "usatoday.com": "USA Today", "latimes.com": "Los Angeles Times",
  "chicagotribune.com": "Chicago Tribune", "bostonglobe.com": "The Boston Globe", "nypost.com": "New York Post",
  "nbcnews.com": "NBC News", "cbsnews.com": "CBS News", "abcnews.go.com": "ABC News", "foxnews.com": "Fox News", "npr.org": "NPR",
  "politico.com": "Politico", "axios.com": "Axios", "bloomberg.com": "Bloomberg", "ft.com": "Financial Times",
  "independent.co.uk": "The Independent", "telegraph.co.uk": "The Telegraph", "thetimes.co.uk": "The Times", "thetimes.com": "The Times",
  "dailymail.co.uk": "Daily Mail", "aljazeera.com": "Al Jazeera", "cnbc.com": "CNBC", "theatlantic.com": "The Atlantic",
  "newyorker.com": "The New Yorker", "wired.com": "Wired", "time.com": "Time", "economist.com": "The Economist",
  "forbes.com": "Forbes", "nationalgeographic.com": "National Geographic", "scientificamerican.com": "Scientific American",
  "smithsonianmag.com": "Smithsonian Magazine", "theverge.com": "The Verge", "arstechnica.com": "Ars Technica", "vox.com": "Vox",
  "slate.com": "Slate", "hbr.org": "Harvard Business Review", "newsweek.com": "Newsweek", "huffpost.com": "HuffPost",
  "businessinsider.com": "Business Insider", "techcrunch.com": "TechCrunch", "medium.com": "Medium", "substack.com": "Substack",
  "youtube.com": "YouTube", "youtu.be": "YouTube", "vimeo.com": "Vimeo", "wikipedia.org": "Wikipedia", "github.com": "GitHub",
  "twitter.com": "X", "x.com": "X", "reddit.com": "Reddit", "stackoverflow.com": "Stack Overflow", "quora.com": "Quora",
  "britannica.com": "Encyclopedia Britannica", "investopedia.com": "Investopedia", "webmd.com": "WebMD", "mayoclinic.org": "Mayo Clinic",
  "cdc.gov": "Centers for Disease Control and Prevention", "who.int": "World Health Organization", "nih.gov": "National Institutes of Health",
  "nasa.gov": "NASA", "un.org": "United Nations", "imdb.com": "IMDb", "goodreads.com": "Goodreads", "amazon.com": "Amazon",
  "linkedin.com": "LinkedIn", "facebook.com": "Facebook", "instagram.com": "Instagram", "tiktok.com": "TikTok", "spotify.com": "Spotify",
  "apple.com": "Apple", "microsoft.com": "Microsoft", "google.com": "Google", "khanacademy.org": "Khan Academy", "ted.com": "TED",
  "psychologytoday.com": "Psychology Today", "healthline.com": "Healthline", "nature.com": "Nature", "sciencedirect.com": "ScienceDirect",
  "jstor.org": "JSTOR", "pewresearch.org": "Pew Research Center", "brookings.edu": "Brookings", "statista.com": "Statista",
  "theconversation.com": "The Conversation", "propublica.org": "ProPublica", "newscientist.com": "New Scientist",
  "technologyreview.com": "MIT Technology Review", "quantamagazine.org": "Quanta Magazine", "pbs.org": "PBS", "cbc.ca": "CBC News",
  "abc.net.au": "ABC News", "smh.com.au": "The Sydney Morning Herald", "scmp.com": "South China Morning Post",
  "hindustantimes.com": "Hindustan Times", "thehindu.com": "The Hindu", "indiatimes.com": "The Times of India", "irishtimes.com": "The Irish Times",
  "spiegel.de": "Der Spiegel", "lemonde.fr": "Le Monde", "elpais.com": "El País", "dw.com": "DW", "france24.com": "France 24",
  "euronews.com": "Euronews", "news.sky.com": "Sky News", "thehill.com": "The Hill", "marketwatch.com": "MarketWatch",
  "rollingstone.com": "Rolling Stone", "variety.com": "Variety", "people.com": "People", "vanityfair.com": "Vanity Fair",
  "vogue.com": "Vogue", "fortune.com": "Fortune", "nymag.com": "New York Magazine", "motherjones.com": "Mother Jones",
};

export function knownSiteName(host: string, path = ""): string | undefined {
  const h = host.toLowerCase().replace(/^www\d?\./, "");
  if (/(^|\.)bbc\.(com|co\.uk)$/.test(h) && !/^\/news\b/.test(path)) return path.startsWith("/sport") ? "BBC Sport" : "BBC";
  if (/(^|\.)wikipedia\.org$/.test(h)) return "Wikipedia";
  if (SITE_NAMES[h]) return SITE_NAMES[h];
  const reg = registrableDomain(h);
  if (/\.substack\.com$/.test(h) || /\.medium\.com$/.test(h)) return undefined; // the publication's own name is better
  return SITE_NAMES[reg];
}

/** "my-cool-site.co.uk" → "My Cool Site". Keeps short acronyms upper-case ("nasa.gov" → "NASA" via list; "cdc" → "CDC"). */
export function prettifyDomain(host: string): string {
  const reg = registrableDomain(host);
  const label = reg.split(".")[0] ?? reg;
  if (/^[a-z]{2,4}$/.test(label) && !/[aeiouy]/.test(label)) return label.toUpperCase();
  const words = label.split(/[-_]+/).filter(Boolean);
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

const TRACKING_PARAMS = /^(utm_\w+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|igsh|si|ref_src|ref_url|_hsenc|_hsmi|mkt_tok|cmpid|ncid|ocid|smid|smtyp|sr_share|share|guccounter|guce_referrer|guce_referrer_sig|__twitter_impression|s_cid|cid|src|sref|ito|at_medium|at_campaign|at_custom\d|rss|output|spm|feature)$/i;

/** Remove tracking params and fragments. YouTube's v/t params are kept. */
export function cleanUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    const isYoutube = /(^|\.)youtube\.com$|^youtu\.be$/.test(u.hostname);
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(k) && !(isYoutube && (k === "v" || k === "t" || k === "list"))) u.searchParams.delete(k);
    }
    let s = u.href;
    if (u.search === "" && s.endsWith("?")) s = s.slice(0, -1);
    return s;
  } catch {
    return raw;
  }
}

/** "/2024/03/05/some-story" → 2024-03-05. */
export function dateFromUrl(url: string): CslItem["issued"] | undefined {
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    return undefined;
  }
  const now = new Date().getUTCFullYear();
  const m = path.match(/\/((?:19|20)\d{2})[\/-](0?[1-9]|1[0-2])(?:[\/-](0?[1-9]|[12]\d|3[01]))?(?:\/|-|$)/);
  if (m && Number(m[1]) <= now) return { "date-parts": [[Number(m[1]), Number(m[2]), ...(m[3] ? [Number(m[3])] : [])]] };
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const n = path.match(/\/((?:19|20)\d{2})\/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\/(0?[1-9]|[12]\d|3[01])(?:\/|$)/i);
  if (n && Number(n[1]) <= now) return { "date-parts": [[Number(n[1]), MONTHS.indexOf(n[2].toLowerCase()) + 1, Number(n[3])]] };
  const c = path.match(/[\/-]((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[\/-]/);
  if (c && Number(c[1]) <= now) return { "date-parts": [[Number(c[1]), Number(c[2]), Number(c[3])]] };
  return undefined;
}

/** Best-effort title from the URL slug: "/news/world-us-canada-12345678" → "World Us Canada". */
export function titleFromUrl(url: string): string | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  const segs = u.pathname.split("/").filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  for (let i = segs.length - 1; i >= 0; i--) {
    let s = segs[i].replace(/\.(html?|php|aspx?|jsp|cfm|shtml|pdf)$/i, "");
    if (/^(index|default|amp|story|article|articles|news|p|post|posts|dp|gp|product|wiki|watch|en|en-us|en-gb|science|pii|abs|abstract|full|fulltext|content|doi|pdf|html|view|item|show|detail|details|page|pages|home)$/i.test(s)) continue;
    s = s.replace(/[-_]?(?:\d{5,}|[a-f0-9]{8,}|[a-z0-9]{20,})$/i, "").replace(/^\d+[-_]/, "");
    if (/^\d+$/.test(s) || s.length < 3 || /^10\.\d+/.test(s)) continue;
    if (!/[-_+\s]/.test(s) && /\d/.test(s)) continue; // opaque id like "c4g4k5w2pr8o"
    const words = s.replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim();
    if (words.split(" ").length < 2 && words.length < 6) continue;
    return toTitleCase(words.charAt(0).toUpperCase() + words.slice(1));
  }
  return undefined;
}

/** Strip a site-name suffix/prefix from a page title ("Story | The Guardian" → "Story"). */
export function stripSiteFromTitle(title: string, siteNames: (string | undefined)[], host = ""): string {
  let t = title.trim();
  const names = siteNames.filter((s): s is string => !!s && s.length > 1).map((s) => s.toLowerCase());
  const label = registrableDomain(host).split(".")[0];
  if (label) names.push(label.toLowerCase(), registrableDomain(host).toLowerCase());
  const norm = (s: string) => s.toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, "");
  const normNames = new Set(names.map(norm).filter(Boolean));
  const isSite = (s: string) => {
    const n = norm(s);
    if (!n) return false;
    if (normNames.has(n)) return true;
    for (const nn of normNames) if (nn.length >= 3 && (n.startsWith(nn) || nn.startsWith(n)) && s.split(/\s+/).length <= 5) return true;
    return false;
  };
  for (let i = 0; i < 2; i++) {
    const m = t.match(/^(.*\S)\s+(?:[|\-–—:·•»/]|::)\s+([^|–—»•·]+)$/);
    if (m && isSite(m[2]) && m[1].length >= 4) {
      t = m[1].trim();
      continue;
    }
    const p = t.match(/^([^|–—»•·]+?)\s+(?:[|\-–—:·•»]|::)\s+(.*\S)$/);
    if (p && isSite(p[1]) && p[2].length >= 4) {
      t = p[2].trim();
      continue;
    }
    break;
  }
  return t;
}

/** CSL type implied by the domain alone, if it has an article signal. */
export function domainArticleType(host: string, path = ""): CslType | undefined {
  if (hostIn(host, NEWS_DOMAINS)) return "article-newspaper";
  if (hostIn(host, MAGAZINE_DOMAINS)) return "article-magazine";
  if (hostIn(host, BLOG_DOMAINS) || /(^|\.)blog\./.test(host) || /^\/blogs?\//.test(path)) return "post-weblog";
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Special handlers                                                    */
/* ------------------------------------------------------------------ */

export type SiteContext = { url: URL; timeoutMs: number };

export function youtubeId(u: URL): string | undefined {
  const h = u.hostname.replace(/^(www|m|music)\./, "");
  if (h === "youtu.be") return u.pathname.slice(1).split("/")[0] || undefined;
  if (h !== "youtube.com" && h !== "youtube-nocookie.com") return undefined;
  if (u.pathname === "/watch") return u.searchParams.get("v") ?? undefined;
  const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
  return m?.[1];
}

async function youtube(ctx: SiteContext): Promise<Found | null> {
  const id = youtubeId(ctx.url);
  if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const [oe, page] = await Promise.all([
    apiJson<{ title?: string; author_name?: string }>(`https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`, { timeoutMs: ctx.timeoutMs }),
    safeFetch(watch, { timeoutMs: ctx.timeoutMs, maxBytes: 1_500_000, headers: { "Accept-Language": "en-US,en;q=0.9", Cookie: "CONSENT=YES+1" } }).catch(() => null),
  ]);
  let title = oe.data?.title;
  let channel = oe.data?.author_name;
  let issued: CslItem["issued"];
  if (page && page.status === 200) {
    const html = decodeBody(page.body, page.contentType);
    const d =
      html.match(/<meta\s+itemprop="(?:datePublished|uploadDate)"\s+content="([^"]+)"/i)?.[1] ??
      html.match(/"(?:publishDate|uploadDate)":"([^"]+)"/)?.[1] ??
      html.match(/"dateText":\{"simpleText":"([^"]+)"/)?.[1];
    issued = isoDate(d);
    if (!title) title = decodeEntities(html.match(/<meta\s+name="title"\s+content="([^"]*)"/i)?.[1] ?? "") || undefined;
    if (!channel) channel = decodeEntities(html.match(/<link\s+itemprop="name"\s+content="([^"]*)"/i)?.[1] ?? "") || undefined;
  }
  if (!title) return null;
  const isShort = ctx.url.pathname.startsWith("/shorts/");
  return {
    item: {
      type: "motion_picture",
      title,
      author: channel ? [{ literal: channel }] : undefined,
      issued,
      "container-title": "YouTube",
      medium: "Video",
      URL: isShort ? `https://www.youtube.com/shorts/${id}` : watch,
      accessed: todayDate(),
    },
    provider: "YouTube",
  };
}

async function vimeo(ctx: SiteContext): Promise<Found | null> {
  if (!/^\/(?:channels\/[\w-]+\/)?\d+/.test(ctx.url.pathname)) return null;
  const r = await apiJson<{ title?: string; author_name?: string; upload_date?: string; video_id?: number }>(
    `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(ctx.url.href)}`,
    { timeoutMs: ctx.timeoutMs },
  );
  if (!r.ok || !r.data?.title) return null;
  return {
    item: {
      type: "motion_picture",
      title: r.data.title,
      author: r.data.author_name ? [{ literal: r.data.author_name }] : undefined,
      issued: isoDate(r.data.upload_date),
      "container-title": "Vimeo",
      medium: "Video",
      URL: r.data.video_id ? `https://vimeo.com/${r.data.video_id}` : ctx.url.href,
      accessed: todayDate(),
    },
    provider: "Vimeo",
  };
}

async function wikipedia(ctx: SiteContext): Promise<Found | null> {
  const m = ctx.url.hostname.match(/^([a-z][a-z-]{1,15})(?:\.m)?\.(wikipedia|wiktionary)\.org$/i);
  if (!m) return null;
  const lang = m[1].toLowerCase();
  const project = m[2].toLowerCase();
  let title: string | undefined;
  const p = ctx.url.pathname.match(/^\/wiki\/(.+)$/);
  if (p) title = p[1];
  else if (ctx.url.searchParams.get("title")) title = ctx.url.searchParams.get("title")!;
  if (!title) return null;
  try {
    title = decodeURIComponent(title);
  } catch {
    /* keep */
  }
  if (/^(Special|Talk|User|File|Category|Help|Portal|Wikipedia|Template):/i.test(title)) return null;
  const r = await apiJson<{ title?: string; displaytitle?: string; timestamp?: string; lang?: string; type?: string; content_urls?: { desktop?: { page?: string } } }>(
    `https://${lang}.${project}.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}?redirect=true`,
    { timeoutMs: ctx.timeoutMs },
  );
  const d = r.data;
  const resolvedTitle = d?.title ?? title.replace(/_/g, " ");
  const isDict = project === "wiktionary";
  return {
    item: {
      type: isDict ? "entry-dictionary" : "entry-encyclopedia",
      title: d?.displaytitle ? htmlToText(d.displaytitle) || resolvedTitle : resolvedTitle,
      "container-title": isDict ? "Wiktionary" : "Wikipedia",
      publisher: "Wikimedia Foundation",
      issued: isoDate(d?.timestamp),
      URL: d?.content_urls?.desktop?.page ?? `https://${lang}.${project}.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
      language: d?.lang ?? lang,
      accessed: todayDate(),
    },
    provider: isDict ? "Wiktionary" : "Wikipedia",
    warnings: r.ok ? undefined : ["Couldn't reach Wikipedia's API; the revision date is missing."],
  };
}

async function github(ctx: SiteContext): Promise<Found | null> {
  const m = ctx.url.pathname.match(/^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree\/[^/]+\/?|releases(?:\/tag\/([^/]+))?\/?)?)?\/?$/);
  if (!m) return null;
  const [, owner, repo, tag] = m;
  if (/^(orgs|topics|features|marketplace|settings|search|explore|sponsors|about|pricing|enterprise|collections|trending|login|join)$/i.test(owner)) return null;
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const t = Math.min(ctx.timeoutMs, 4000);
  const [repoR, relR, userR] = await Promise.all([
    apiJson<{ name?: string; full_name?: string; description?: string; html_url?: string; pushed_at?: string; created_at?: string; owner?: { login?: string; type?: string } }>(base, { timeoutMs: t, headers }),
    apiJson<{ tag_name?: string; name?: string; published_at?: string }>(tag ? `${base}/releases/tags/${encodeURIComponent(tag)}` : `${base}/releases/latest`, { timeoutMs: t, headers }),
    apiJson<{ name?: string; login?: string; type?: string }>(`https://api.github.com/users/${encodeURIComponent(owner)}`, { timeoutMs: t, headers }),
  ]);
  if (!repoR.ok || !repoR.data?.name) return null; // rate-limited or private: fall back to the page
  const r = repoR.data;
  const ownerName = userR.data?.name?.trim();
  const isOrg = (r.owner?.type ?? userR.data?.type) === "Organization";
  let author: CslItem["author"];
  if (ownerName && !isOrg && /\s/.test(ownerName)) author = parseNames([ownerName]);
  else author = [{ literal: ownerName || r.owner?.login || owner }];
  const rel = relR.ok ? relR.data : undefined;
  return {
    item: {
      type: "software",
      title: r.name,
      author,
      version: rel?.tag_name?.replace(/^v(?=\d)/, ""),
      issued: isoDate(rel?.published_at ?? r.pushed_at),
      publisher: "GitHub",
      URL: r.html_url ?? `https://github.com/${owner}/${repo}`,
      abstract: r.description,
      accessed: todayDate(),
    },
    provider: "GitHub",
  };
}

async function twitter(ctx: SiteContext): Promise<Found | null> {
  const m = ctx.url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d+)/);
  if (!m) return null;
  const canonical = `https://x.com/${m[1]}/status/${m[2]}`;
  const r = await apiJson<{ author_name?: string; html?: string }>(`https://publish.twitter.com/oembed?url=${encodeURIComponent(canonical)}&omit_script=1&dnt=true`, { timeoutMs: ctx.timeoutMs });
  const html = r.data?.html ?? "";
  const text = htmlToText(html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "").replace(/\s*pic\.twitter\.com\/\S+/g, "").trim();
  const dateText = htmlToText(html.match(/<a\b[^>]*>([^<]*\d{4})<\/a>\s*<\/blockquote>/i)?.[1] ?? "");
  const name = r.data?.author_name;
  const title = text ? (text.length > 140 ? text.slice(0, 140).replace(/\s+\S*$/, "") + "…" : text) : undefined;
  return {
    item: {
      type: "post",
      title: title ?? `Post by @${m[1]}`,
      author: name ? [{ literal: name }] : [{ literal: `@${m[1]}` }],
      issued: isoDate(dateText),
      "container-title": "X",
      genre: "Post",
      URL: canonical,
      accessed: todayDate(),
    },
    provider: "X",
    warnings: r.ok ? undefined : ["Couldn't read the post; please fill in the text and date."],
  };
}

/** Run a special handler for this URL if one exists. null = use the generic path. */
export async function siteHandler(url: URL, timeoutMs: number): Promise<Found | null> {
  const h = url.hostname.toLowerCase().replace(/^www\./, "");
  const ctx = { url, timeoutMs };
  try {
    if (/(^|\.)youtube(-nocookie)?\.com$|^youtu\.be$/.test(h)) return await youtube(ctx);
    if (h === "vimeo.com" || h === "player.vimeo.com") return await vimeo(ctx);
    if (/\.(wikipedia|wiktionary)\.org$/.test(h)) return await wikipedia(ctx);
    if (h === "github.com") return await github(ctx);
    if (h === "twitter.com" || h === "x.com" || h === "mobile.twitter.com" || h === "mobile.x.com") return await twitter(ctx);
  } catch {
    return null;
  }
  return null;
}

export type RoutedId = { kind: "doi" | "arxiv" | "pmid" | "pmcid" | "isbn"; value: string };

/** URLs that are really identifiers (doi.org, arXiv, PubMed, PMC, Amazon books, bioRxiv). */
export function identifierFromUrl(url: URL): RoutedId | undefined {
  const h = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = (() => {
    try {
      return decodeURIComponent(url.pathname);
    } catch {
      return url.pathname;
    }
  })();
  if (h === "doi.org" || h === "dx.doi.org") {
    const d = path.replace(/^\//, "");
    if (/^10\.\d{4,9}\//.test(d)) return { kind: "doi", value: d };
  }
  if (h === "arxiv.org" || h === "export.arxiv.org") {
    const m = path.match(/^\/(?:abs|pdf|html)\/(.+?)(?:\.pdf)?\/?$/);
    if (m) return { kind: "arxiv", value: m[1] };
  }
  if (h === "pubmed.ncbi.nlm.nih.gov") {
    const m = path.match(/^\/(\d{1,9})\/?$/);
    if (m) return { kind: "pmid", value: m[1] };
  }
  if (h === "ncbi.nlm.nih.gov" || h === "pmc.ncbi.nlm.nih.gov" || h === "europepmc.org") {
    const pmc = path.match(/\/(PMC\d+)\/?/i);
    if (pmc) return { kind: "pmcid", value: pmc[1].toUpperCase() };
    const pm = path.match(/^\/pubmed\/(\d+)/) ?? path.match(/^\/(?:abstract|article)\/MED\/(\d+)/i);
    if (pm) return { kind: "pmid", value: pm[1] };
  }
  if (/(^|\.)(biorxiv|medrxiv)\.org$/.test(h)) {
    const m = path.match(/\/content\/(10\.1101\/(?:\d{4}\.\d{2}\.\d{2}\.)?\d{6,8})/);
    if (m) return { kind: "doi", value: m[1] };
  }
  if (/(^|\.)amazon\.[a-z.]+$/.test(h)) {
    const m = path.match(/\/(?:dp|gp\/product|exec\/obidos\/ASIN|o\/ASIN)\/([0-9X]{10})(?:[/?]|$)/i);
    if (m && isbn10Valid(m[1])) return { kind: "isbn", value: m[1].toUpperCase() };
  }
  if (h === "openlibrary.org") {
    const m = path.match(/^\/isbn\/([\dX-]{10,17})/i);
    if (m) return { kind: "isbn", value: m[1] };
  }
  return undefined;
}

function isbn10Valid(s: string): boolean {
  if (!/^\d{9}[\dX]$/i.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (s[i].toUpperCase() === "X" ? 10 : Number(s[i])) * (10 - i);
  return sum % 11 === 0;
}

/** A DOI embedded in a publisher URL (/doi/abs/10.1002/x, ?id=10.1371/...). */
export function doiFromUrl(url: URL): string | undefined {
  const dec = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const path = dec(url.pathname);
  const m = path.match(/(10\.\d{4,9}\/[^\s?#]+)/);
  if (m) {
    let d = m[1]
      .replace(/\/(full|abstract|abs|pdf|epdf|pdfdirect|figures|references|citedby|summary|fulltext|html|meta|suppl|tables|info|metrics|comments)(\/.*)?$/i, "")
      .replace(/\.(pdf|html?|xml)$/i, "")
      .replace(/[.,;)\]]+$/, "");
    // Springer/Nature style "/article/10.1007/s00134-020-06294-x" is complete; strip trailing slashes.
    d = d.replace(/\/+$/, "");
    return d.toLowerCase();
  }
  for (const [, v] of url.searchParams) {
    const dv = dec(v);
    const q = dv.match(/^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/\S+)$/i);
    if (q) return q[1].toLowerCase();
  }
  return undefined;
}
