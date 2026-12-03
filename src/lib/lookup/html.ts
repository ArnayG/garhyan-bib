/**
 * Dependency-free HTML metadata scanner. Not a full HTML parser: it tokenizes
 * tags with a robust attribute regex, which is all we need for <meta>, <link>,
 * <time>, JSON-LD and a few byline heuristics. Works on truncated documents.
 */

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„", laquo: "«", raquo: "»",
  copy: "©", reg: "®", trade: "™", middot: "·", bull: "•", deg: "°", times: "×", divide: "÷",
  euro: "€", pound: "£", yen: "¥", cent: "¢", sect: "§", para: "¶", shy: "", zwj: "", zwnj: "",
  thinsp: " ", ensp: " ", emsp: " ", prime: "′", Prime: "″", dagger: "†", Dagger: "‡",
  aacute: "á", Aacute: "Á", agrave: "à", Agrave: "À", acirc: "â", Acirc: "Â", auml: "ä", Auml: "Ä", atilde: "ã", Atilde: "Ã", aring: "å", Aring: "Å", aelig: "æ", AElig: "Æ",
  ccedil: "ç", Ccedil: "Ç", eacute: "é", Eacute: "É", egrave: "è", Egrave: "È", ecirc: "ê", Ecirc: "Ê", euml: "ë", Euml: "Ë",
  iacute: "í", Iacute: "Í", igrave: "ì", Igrave: "Ì", icirc: "î", Icirc: "Î", iuml: "ï", Iuml: "Ï",
  ntilde: "ñ", Ntilde: "Ñ", oacute: "ó", Oacute: "Ó", ograve: "ò", Ograve: "Ò", ocirc: "ô", Ocirc: "Ô", ouml: "ö", Ouml: "Ö", otilde: "õ", Otilde: "Õ", oslash: "ø", Oslash: "Ø",
  uacute: "ú", Uacute: "Ú", ugrave: "ù", Ugrave: "Ù", ucirc: "û", Ucirc: "Û", uuml: "ü", Uuml: "Ü", yacute: "ý", Yacute: "Ý", yuml: "ÿ",
  szlig: "ß", eth: "ð", ETH: "Ð", thorn: "þ", THORN: "Þ", oelig: "œ", OElig: "Œ", scaron: "š", Scaron: "Š", zcaron: "ž", Zcaron: "Ž",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", lambda: "λ", mu: "μ", pi: "π", sigma: "σ", omega: "ω",
  colon: ":", comma: ",", period: ".", excl: "!", quest: "?", num: "#", dollar: "$", percnt: "%", lpar: "(", rpar: ")", sol: "/", bsol: "\\", verbar: "|",
};

export function decodeEntities(s: string): string {
  if (!s || s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (m, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return m;
      try {
        return String.fromCodePoint(code);
      } catch {
        return m;
      }
    }
    const v = NAMED[body] ?? NAMED[body.toLowerCase()];
    return v !== undefined ? v : m;
  });
}

/** Remove tags, decode entities, collapse whitespace. */
export function htmlToText(s: string): string {
  return decodeEntities(
    s
      .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/[ \s]+/g, " ")
    .trim();
}

const ATTR_RE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;

function parseAttrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(s))) {
    const k = m[1].toLowerCase();
    if (k in out) continue;
    out[k] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

export type JsonLdNode = Record<string, unknown>;

export type HtmlLink = { rel: string; href: string; type?: string; title?: string; hreflang?: string };

export type HtmlMeta = {
  /** meta[name|property|itemprop|http-equiv] → content values (keys lowercased), in document order. */
  meta: Record<string, string[]>;
  links: HtmlLink[];
  /** Flattened JSON-LD nodes (top-level, @graph members, mainEntity). */
  jsonld: JsonLdNode[];
  /** JSON-LD nodes by @id, for resolving references. */
  jsonldById: Record<string, JsonLdNode>;
  title?: string;
  h1?: string;
  lang?: string;
  canonical?: string;
  /** <time datetime> values in document order. */
  times: string[];
  /** Non-<meta> elements with itemprop: itemprop → content/datetime/text. */
  itemprops: Record<string, string[]>;
  /** Raw byline texts (rel=author, itemprop=author, class*=byline/author). */
  bylines: string[];
  /** DOIs from doi.org links (deduped, in order). */
  doiLinks: string[];
};

function push(map: Record<string, string[]>, k: string, v: string) {
  if (!k || !v) return;
  (map[k] ??= []).push(v);
}

function resolveHref(href: string, base: string): string {
  try {
    return new URL(href, base).href;
  } catch {
    return href;
  }
}

function tryParseJson(raw: string): unknown {
  const s = raw.trim().replace(/^<!\[CDATA\[|\]\]>$/g, "").replace(/^\s*\/\/.*$/gm, "");
  try {
    return JSON.parse(s);
  } catch {
    try {
      // Common breakage: raw newlines/tabs in strings, trailing commas.
      return JSON.parse(s.replace(/[\u0000-\u001f]+/g, " ").replace(/,\s*([}\]])/g, "$1"));
    } catch {
      return undefined;
    }
  }
}

function flattenJsonLd(data: unknown, out: JsonLdNode[], byId: Record<string, JsonLdNode>, depth = 0) {
  if (depth > 4 || !data) return;
  if (Array.isArray(data)) {
    for (const d of data) flattenJsonLd(d, out, byId, depth + 1);
    return;
  }
  if (typeof data !== "object") return;
  const node = data as JsonLdNode;
  if (Array.isArray(node["@graph"])) {
    flattenJsonLd(node["@graph"], out, byId, depth + 1);
    if (!node["@type"]) return;
  }
  out.push(node);
  if (typeof node["@id"] === "string") byId[node["@id"] as string] ??= node;
  const main = node.mainEntity ?? node.mainEntityOfPage;
  if (main && typeof main === "object" && !Array.isArray(main) && (main as JsonLdNode)["@type"]) flattenJsonLd(main, out, byId, depth + 1);
}

const BYLINE_CLASS = /(?:^|[\s_-])(?:byline|by-line|author|authors|author-?name|authorname|contributor|contributor-?name|writer|article-?author|post-?author|entry-?author)(?:$|[\s_-])/i;
const BYLINE_EXCLUDE_CLASS = /(?:bio|avatar|image|img|photo|pic|thumb|icon|follow|social|twitter|more|list|section|box|card|wrapper|container|description|about|recirc|related)/i;

const tagScanners = new Map<string, RegExp>();

/** Text content of the element starting at `start` (just after its open tag), with depth counting. */
function elementText(html: string, start: number, tag: string, limit = 3000): string {
  let re = tagScanners.get(tag);
  if (!re) {
    re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
    if (tagScanners.size < 100) tagScanners.set(tag, re); // pages can invent tag names; keep the cache small
  }
  re.lastIndex = start;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m.index - start > limit) break;
    if (m[1]) depth--;
    else if (!m[0].endsWith("/>")) depth++;
    if (depth === 0) return htmlToText(html.slice(start, m.index));
  }
  return htmlToText(html.slice(start, Math.min(html.length, start + 300)));
}

const VOID_TAGS = new Set(["meta", "link", "img", "br", "hr", "input", "source", "base", "area", "col", "embed", "param", "track", "wbr"]);

export function parseHtml(rawHtml: string, baseUrl: string): HtmlMeta {
  const html = rawHtml.length > 3_000_000 ? rawHtml.slice(0, 3_000_000) : rawHtml;
  const out: HtmlMeta = { meta: {}, links: [], jsonld: [], jsonldById: {}, times: [], itemprops: {}, bylines: [], doiLinks: [] };

  // JSON-LD first (before scripts are stripped).
  const ldRe = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = ldRe.exec(html))) {
    const attrs = parseAttrs(m[1]);
    if (!/ld\+json/i.test(attrs.type ?? "")) continue;
    const data = tryParseJson(m[2]);
    if (data) flattenJsonLd(data, out.jsonld, out.jsonldById);
  }

  // Strip comments, scripts, styles (their contents confuse tag scanning).
  const doc = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");

  const titleM = doc.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  if (titleM) out.title = htmlToText(titleM[1]) || undefined;
  const h1M = doc.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i);
  if (h1M) out.h1 = htmlToText(h1M[1]).slice(0, 400) || undefined;

  const doiSet = new Set<string>();
  const tagRe = /<([a-zA-Z][a-zA-Z0-9:-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>`]+))?)*)\s*\/?>/g;
  let bylineCount = 0;
  while ((m = tagRe.exec(doc))) {
    const tag = m[1].toLowerCase();
    const attrStr = m[2];
    if (!attrStr) continue;
    const a = parseAttrs(attrStr);
    if (tag === "meta") {
      const content = (a.content ?? a.value ?? "").trim();
      if (a.charset && !content) continue;
      for (const keyAttr of ["name", "property", "itemprop", "http-equiv"]) {
        const k = a[keyAttr];
        if (k) for (const key of k.toLowerCase().split(/\s+/)) push(out.meta, key, content);
      }
      continue;
    }
    if (tag === "link") {
      if (!a.href) continue;
      const href = resolveHref(a.href, baseUrl);
      const rel = (a.rel ?? "").toLowerCase();
      out.links.push({ rel, href, type: a.type, title: a.title, hreflang: a.hreflang });
      if (rel.split(/\s+/).includes("canonical") && !out.canonical) out.canonical = href;
      if (a.itemprop) push(out.itemprops, a.itemprop.toLowerCase(), href);
      continue;
    }
    if (tag === "html") {
      if (a.lang && !out.lang) out.lang = a.lang;
      else if (a["xml:lang"] && !out.lang) out.lang = a["xml:lang"];
      continue;
    }
    if (tag === "time") {
      const dt = a.datetime ?? a.content;
      if (dt && out.times.length < 20) out.times.push(dt.trim());
    }
    if (tag === "a" && a.href) {
      const dm = a.href.match(/^(?:https?:)?\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/[^\s"'<>?#]+)/i);
      if (dm) {
        try {
          doiSet.add(decodeURIComponent(dm[1]).replace(/[.,;)\]]+$/, "").toLowerCase());
        } catch {
          doiSet.add(dm[1].toLowerCase());
        }
      }
    }
    const isVoid = VOID_TAGS.has(tag) || m[0].endsWith("/>");
    if (a.itemprop) {
      const val = a.content ?? a.datetime;
      const prop = a.itemprop.toLowerCase();
      if (val) push(out.itemprops, prop, val.trim());
      else if (!isVoid && /^(name|headline|author|datepublished|uploaddate|publisher|creator)$/.test(prop)) {
        const txt = elementText(doc, tagRe.lastIndex, tag, 1500);
        if (txt && txt.length < 300) push(out.itemprops, prop, txt);
        else if (prop === "author" || prop === "creator" || prop === "publisher") {
          // <span itemprop="author"><link itemprop="name" content="..."></span>
          const inner = doc.slice(tagRe.lastIndex, tagRe.lastIndex + 1500);
          const nm = inner.match(/<(?:link|meta)\b[^>]*itemprop=["']?name["']?[^>]*content=["']([^"']+)["']/i) ?? inner.match(/<(?:link|meta)\b[^>]*content=["']([^"']+)["'][^>]*itemprop=["']?name["']?/i);
          if (nm) push(out.itemprops, prop, decodeEntities(nm[1]).trim());
        }
      }
    }
    // Bylines
    if (bylineCount < 12 && !isVoid) {
      const cls = a.class ?? "";
      const isRelAuthor = (a.rel ?? "").toLowerCase().split(/\s+/).includes("author");
      const isPropAuthor = (a.itemprop ?? "").toLowerCase() === "author";
      const isClassAuthor = BYLINE_CLASS.test(cls) && !BYLINE_EXCLUDE_CLASS.test(cls);
      const isDataAuthor = /author|byline/i.test(a["data-testid"] ?? a["data-component"] ?? "");
      if (isRelAuthor || isPropAuthor || isClassAuthor || isDataAuthor) {
        const txt = elementText(doc, tagRe.lastIndex, tag, 2000);
        if (txt && txt.length <= 200) {
          out.bylines.push(txt);
          bylineCount++;
        }
      }
    }
  }
  out.doiLinks = [...doiSet];
  return out;
}

/* ------------------------------------------------------------------ */
/* Accessors                                                           */
/* ------------------------------------------------------------------ */

/** First non-empty meta content among keys (keys are lowercase). */
export function metaFirst(h: HtmlMeta, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = h.meta[k]?.find((x) => x && x.trim());
    if (v) return v.trim();
  }
  return undefined;
}

/** All non-empty meta contents for the first key that has any. */
export function metaAll(h: HtmlMeta, ...keys: string[]): string[] {
  for (const k of keys) {
    const v = h.meta[k]?.map((x) => x.trim()).filter(Boolean);
    if (v?.length) return v;
  }
  return [];
}

export function jsonLdTypes(node: JsonLdNode): string[] {
  const t = node["@type"];
  const list = Array.isArray(t) ? t : t ? [t] : [];
  return list.filter((x): x is string => typeof x === "string").map((x) => x.replace(/^https?:\/\/schema\.org\//, ""));
}

/** Resolve an @id-only reference against the page's JSON-LD nodes. */
export function resolveRef(h: HtmlMeta, v: unknown): unknown {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as JsonLdNode;
    const id = o["@id"];
    if (typeof id === "string" && Object.keys(o).length <= 2 && h.jsonldById[id]) return h.jsonldById[id];
  }
  return v;
}

/** A JSON-LD value as a plain string (handles {"@value"}, {name}, arrays). */
export function ldString(v: unknown): string | undefined {
  if (v == null) return undefined;
  if (typeof v === "string") return decodeEntities(v).trim() || undefined;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) {
    for (const x of v) {
      const s = ldString(x);
      if (s) return s;
    }
    return undefined;
  }
  if (typeof v === "object") {
    const o = v as JsonLdNode;
    return ldString(o["@value"] ?? o.name ?? o.headline);
  }
  return undefined;
}

export function asArray<T = unknown>(v: unknown): T[] {
  if (v == null) return [];
  return (Array.isArray(v) ? v : [v]) as T[];
}
