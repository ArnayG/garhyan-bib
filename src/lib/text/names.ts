/**
 * Personal / corporate name parsing into CSL-JSON name objects.
 *
 * Handles "Last, First", "First Middle Last", initials, particles
 * (CSL non-dropping-particle), suffixes, honorifics and degrees, news-site
 * bylines, PubMed-style "Smith JA" lists, ALL-CAPS names and organizations.
 * Self-contained: no imports besides types.
 */
import type { CslName } from "../types";

// ---------------------------------------------------------------------------
// Word lists
// ---------------------------------------------------------------------------

/** Lowercase particles that may precede a family name. Multi-word particles are built from these. */
const PARTICLES = new Set([
  "van", "von", "de", "da", "das", "dos", "do", "del", "della", "delle", "dei", "degli", "di", "du", "des",
  "la", "le", "lo", "ten", "ter", "te", "den", "der", "dem", "het", "'t", "bin", "ibn", "bint", "ben", "al", "el",
  "zu", "zum", "zur", "op", "af", "av", "y", "e", "St.",
].map((x) => x.toLowerCase()));

/** Arabic-style hyphenated article prefixes, kept as a particle ending in "-". */
const HYPHEN_PARTICLE = /^(al|el|ad|an|ar|as|ash|at|az|ul)-(?=\p{L})/iu;

/** Apostrophe particles: d'Estaing, l'Hôpital. */
const APOS_PARTICLE = /^(d|l|dell)['’](?=\p{L})/u;

/** Capitalised particles that are glued to the family name (Martin Van Buren, Robert De Niro). */
const CAP_PARTICLES = new Set(["Van", "Von", "De", "Da", "Di", "Du", "Del", "Della", "Le", "La", "St.", "St", "Ten", "Ter", "Mac", "Mc"]);

const SUFFIX_RE = /^(jr\.?|sr\.?|jnr\.?|snr\.?|ii|iii|iv|2nd|3rd|4th)$/i;

const HONORIFIC_RE = /^(dr|prof|professor|mr|mrs|ms|mx|miss|sir|dame|rev|reverend|hon|fr|sr|capt|col|gen|lt|sgt|rabbi|imam|pastor|father|sister|judge|justice|sen|rep|gov|pres)\.?$/i;

const DEGREE_RE = /^(ph\.?\s?d\.?|m\.?d\.?|d\.?o\.?|mph|m\.?p\.?h\.?|rn|r\.?n\.?|esq\.?|dds|d\.?d\.?s\.?|mba|m\.?b\.?a\.?|msc|m\.?sc\.?|bsc|b\.?sc\.?|ba|b\.?a\.?|ma|m\.?a\.?|ms|m\.?s\.?|bs|b\.?s\.?|jd|j\.?d\.?|llm|ll\.?m\.?|lld|edd|ed\.?d\.?|dphil|d\.?phil\.?|frcp|frcs|facp|facs|faan|pharmd|pharm\.?d\.?|dvm|psyd|psy\.?d\.?|lcsw|np|pa-c|cpa|cfa|pe|obe|mbe|cbe|kbe|frs|rd|crnp|dnp|msn|bsn|mpp|mpa|mfa|mres|mphil|m\.?phil\.?)$/i;

/** Role / noise phrases found in news-site bylines. */
const ROLE_WORD = "(?:writer|writers|reporter|reporters|correspondent|correspondents|editor|editors|columnist|columnists|contributor|contributors|producer|producers|analyst|analysts|journalist|journalists|author|authors|photographer|photographers|critic|blogger|intern|anchor|host)";
const ROLE_RE = new RegExp(
  `^(?:(?:the\\s+)?(?:[\\w.'&-]+\\s+){0,4})?(?:staff|${ROLE_WORD})(?:\\s+(?:writer|reporter|${ROLE_WORD}))?$`,
  "i",
);
const NOISE_EXACT = /^(?:staff|contributor|contributors|guest|guest author|guest post|admin|administrator|editor|editors|editorial|editorial staff|editorial team|editorial board|anonymous|anon|unknown|unknown author|n\/a|na|none|null|undefined|author|by|wire|wire service|wires|agencies|news desk|newsdesk|web desk|digital desk|desk|team|the editors|opinion|analysis|commentary|updated|published|share|follow|more|and|with|written by|posted by|copyright)$/i;

/** Organization keywords (case-insensitive, whole word). Strong = enough on their own. */
const ORG_STRONG = [
  "inc", "incorporated", "llc", "l\\.l\\.c", "ltd", "limited", "plc", "gmbh", "ag", "s\\.a", "sa", "pty", "corp", "corporation", "company", "co\\.", "llp", "lp",
  "university", "universit[éaày]", "universidad", "université", "universität", "college", "institute", "institut", "instituto", "institution", "school", "academy", "académie",
  "association", "associates", "society", "organization", "organisation", "organizations", "foundation", "fondation", "department", "dept", "ministry", "agency", "agencies",
  "council", "committee", "board", "bureau", "center", "centre", "centers", "centres", "commission", "group", "groups", "news", "press", "times", "network", "networks", "team",
  "government", "administration", "authority", "federation", "consortium", "coalition", "alliance", "collaboration", "collaborative", "collaborators", "investigators",
  "office", "services", "service", "laboratory", "laboratories", "labs", "hospital", "clinic", "museum", "library", "libraries", "archives", "commonwealth", "parliament",
  "congress", "senate", "assembly", "court", "nations", "republic", "kingdom", "states", "magazine", "journal", "gazette", "herald", "tribune", "telegraph", "chronicle",
  "broadcasting", "television", "radio", "studios", "studio", "pictures", "productions", "entertainment", "records", "publishing", "publishers", "publications", "media",
  "systems", "technologies", "technology", "solutions", "software", "partners", "partnership", "initiative", "program", "programme", "project", "taskforce", "task force",
  "contributors", "wikipedia", "reuters", "bloomberg", "associated press", "staff", "editors", "editorial", "union", "league", "party", "trust", "fund", "bank", "church",
  "police", "army", "navy", "air force", "club", "cooperative", "co-op", "federal", "industries", "international", "worldwide", "global", "holdings", "enterprises", "ventures",
  "airlines", "motors", "pharmaceuticals", "unesco", "unicef", "who", "cdc", "nih", "nasa", "fda", "epa", "noaa", "oecd", "imf", "nhs", "bbc", "cnn", "npr", "pbs", "abc", "nbc", "cbs",
  "wiki", "blog", "online", "post", "daily", "weekly", "monthly", "review", "quarterly", "observer", "guardian", "independent", "economist", "mirror", "express", "sun", "examiner",
];
const ORG_RE = new RegExp(`(?:^|[\\s,(\\-])(?:${ORG_STRONG.join("|")})(?=$|[\\s,.)\\-])`, "iu");
/** Keywords that are also common surnames — need extra evidence (≥3 words, "The", or "of"). */
const ORG_WEAK = new Set(["post", "bank", "trust", "fund", "union", "party", "court", "board", "sun", "express", "mirror", "daily", "observer", "guardian", "independent", "review", "online", "blog", "global", "international", "federal", "who", "abc", "sa", "ag", "lp", "co.", "group", "team", "press", "church", "club", "library", "media", "studio", "records", "service", "office", "examiner", "times", "news", "weekly", "monthly"]);
const ORG_ADJ_RE = /^(?:the\s+)?(?:world|national|international|american|european|british|royal|federal|general|global|united|canadian|australian|indian|chinese|japanese|german|french|african|asian|pacific|atlantic|northern|southern|eastern|western|central|new york|state|city|county|public|university)\s+\p{Lu}/iu;
/** Single-token acronyms longer than the default limit that are well-known organizations. */
const KNOWN_ACRONYMS = new Set(["UNESCO", "UNICEF", "UNHCR", "NAACP", "USAID", "INTERPOL", "EUROSTAT", "OPEC", "NATO", "IUPAC", "ASHRAE", "UNAIDS", "CERN", "IPCC"]);
/** Acronyms that mark a multi-word name as an organization ("NASA JPL", "WHO Europe"). */
const ORG_ACRONYMS = new Set(["NASA", "WHO", "CDC", "NIH", "FDA", "BBC", "CNN", "NPR", "PBS", "NBC", "CBS", "ABC", "IEEE", "ACM", "APA", "MLA", "AMA", "USDA", "EPA", "IMF", "OECD", "NHS", "UN", "EU"]);

/** Known Mac- names that take an internal capital (vs Mace, Macy, Mack, Machado...). */
const MAC_NAMES = new Set([
  "arthur", "donald", "kenzie", "leod", "millan", "gregor", "intyre", "lean", "neil", "pherson", "kay", "dougall", "farlane", "innes", "kinnon",
  "aulay", "bride", "cormack", "dowell", "guire", "intosh", "laren", "namara", "queen", "rae", "tavish", "allister", "alister", "askill", "beth",
  "callum", "coll", "crae", "culloch", "donnell", "duff", "ewan", "fadden", "fie", "gill", "gillivray", "gowan", "gregor", "iver", "kenna", "kinlay",
  "kinley", "lachlan", "lennan", "lachlan", "mahon", "manus", "master", "nab", "naughton", "nally", "neill", "nicol", "phail", "quarrie", "quarrie",
  "ritchie", "sween", "vicar", "william", "williams", "carthy", "cartney", "auley", "dermott", "ginnis", "laughlin", "lellan", "lure", "murray",
]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const hasLower = (s: string) => /\p{Ll}/u.test(s);
const hasUpper = (s: string) => /\p{Lu}/u.test(s);
const isAllCaps = (s: string) => hasUpper(s) && !hasLower(s);
const isAllLower = (s: string) => hasLower(s) && !hasUpper(s);
const isInitial = (t: string) => /^\p{Lu}\.?$/u.test(t) || /^(?:\p{Lu}\.){2,}$/u.test(t) || /^\p{Lu}\.-\p{Lu}\.?$/u.test(t);
const stripDiacritics = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const CJK_RE = /[぀-ヿ㐀-鿿가-힯]/;

/** Capitalize one word: o'brien → O'Brien, mcdonald → McDonald, macarthur → MacArthur, jean-paul → Jean-Paul. */
function capWord(w: string): string {
  return w
    .toLowerCase()
    .split(/(-)/)
    .map((part) => {
      if (part === "-" || !part) return part;
      let p = part.charAt(0).toUpperCase() + part.slice(1);
      // O'Brien, D'Angelo, L'Engle
      p = p.replace(/^(\p{Lu})(['’])(\p{Ll})/u, (_, a, b, c) => a + b + c.toUpperCase());
      if (/^Mc\p{Ll}{2,}/u.test(p)) p = "Mc" + p.charAt(2).toUpperCase() + p.slice(3);
      else if (/^Mac\p{Ll}{2,}/u.test(p) && MAC_NAMES.has(p.slice(3))) p = "Mac" + p.charAt(3).toUpperCase() + p.slice(4);
      return p;
    })
    .join("");
}

/** Fix the case of a whole name string if it is ALL CAPS or all lowercase; leaves mixed case alone. */
export function fixNameCase(s: string): string {
  if (!(isAllCaps(s) || isAllLower(s))) return s;
  const tokens = s.split(/(\s+)/);
  const words = tokens.filter((t) => t.trim());
  let wi = 0;
  return tokens
    .map((t) => {
      if (!t.trim()) return t;
      const idx = wi++;
      const bare = t.replace(/,$/, "");
      const comma = t.endsWith(",") ? "," : "";
      const low = bare.toLowerCase();
      // Particles in non-initial, non-final position stay lowercase.
      if (idx > 0 && idx < words.length - 1 && PARTICLES.has(low)) return low + comma;
      if (SUFFIX_RE.test(bare)) return (/^(ii|iii|iv)$/i.test(bare) ? bare.toUpperCase() : capWord(bare)) + comma;
      if (/^\p{L}\.?$/u.test(bare) || /^(?:\p{L}\.)+$/u.test(bare)) return bare.toUpperCase() + comma; // initials
      if (HYPHEN_PARTICLE.test(bare)) {
        const m = bare.match(HYPHEN_PARTICLE)!;
        return m[1].toLowerCase() + "-" + capWord(bare.slice(m[0].length)) + comma;
      }
      return capWord(bare) + comma;
    })
    .join("");
}

/** "J.R.R." → "J. R. R.", "John F" → "John F.", "J-P" kept. */
function normalizeGiven(g: string): string {
  let s = g.replace(/(\p{Lu})\.(?=\p{Lu})/gu, "$1. ");
  s = s
    .split(/\s+/)
    .map((t) => (/^\p{Lu}$/u.test(t) ? t + "." : t))
    .join(" ");
  return s.trim();
}

/** "AB" → "A. B." (PubMed initials). */
function expandInitials(s: string): string {
  return [...s].map((c) => c + ".").join(" ");
}

function isPubmedInitials(t: string): boolean {
  return /^\p{Lu}{1,3}$/u.test(t);
}

function isSuffixToken(t: string): boolean {
  return SUFFIX_RE.test(t.replace(/,$/, ""));
}

function formatSuffix(t: string): string {
  const b = t.replace(/,$/, "");
  if (/^(ii|iii|iv)$/i.test(b)) return b.toUpperCase();
  if (/^jr\.?$/i.test(b)) return "Jr.";
  if (/^sr\.?$/i.test(b)) return "Sr.";
  if (/^jnr\.?$/i.test(b)) return "Jnr.";
  if (/^snr\.?$/i.test(b)) return "Snr.";
  return b;
}

function isDegree(t: string): boolean {
  return DEGREE_RE.test(t.trim().replace(/,$/, ""));
}

/** Strip honorifics (leading), degrees (trailing), parenthesised roles, emails, handles. */
function stripDecorations(raw: string): string {
  let s = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[  -​]/g, " ")
    .replace(/\S+@\S+\.\S+/g, " ")
    .replace(/(^|\s)@[\w.]+/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\((?:eds?|editors?|trans|translator|comp|compiler|ill|illustrator|dir|director|producer|host|narrator|author|ed|org|coord)\.?\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Leading honorifics (possibly several: "Prof. Dr.")
  for (;;) {
    const m = s.match(/^([\p{L}]+\.?)\s+(?=\S)/u);
    if (!m) break;
    if (!HONORIFIC_RE.test(m[1])) break;
    s = s.slice(m[0].length);
  }
  // Trailing degrees: ", PhD", " MD", ", M.D., M.P.H."
  for (;;) {
    const m = s.match(/(?:,\s*|\s+)([\p{L}.\-]+)\s*,?$/u);
    if (!m || !isDegree(m[1])) break;
    // Don't strip if it would leave nothing meaningful, or "MA" etc. is really an initial in PubMed ("Smith MA")
    const before = s.slice(0, m.index).trim();
    if (!before) break;
    const sep = m[0].trimStart().startsWith(",") || m[0].startsWith(",");
    if (!sep && /^\p{Lu}{1,3}$/u.test(m[1]) && before.split(/\s+/).length === 1) break; // "Smith MA"
    if (!sep && /^(ma|ba|ms|bs|pe|np|rd|sa|do)$/i.test(m[1])) break; // ambiguous without comma
    s = before.replace(/,$/, "").trim();
  }
  return s.replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, "").trim();
}

// ---------------------------------------------------------------------------
// Organizations
// ---------------------------------------------------------------------------

/** True if the string looks like a corporate / group author rather than a person. */
export function isOrganization(raw: string): boolean {
  const s = raw.trim().replace(/\s+/g, " ");
  if (!s) return false;
  if (/\d/.test(s) && !/^\p{L}.*\b(?:ii|iii|iv|2nd|3rd)\b/iu.test(s)) return true; // "3M", "Studio 54", "Area 51"
  if (/^[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|gov|edu|io|co|uk|de|fr|info|news|ca|au|in)\b/i.test(s)) return true; // domain names
  const tokens = s.split(" ");
  // Acronyms: NASA, WHO, U.S., AT&T, BBC
  if (tokens.length === 1) {
    const raw0 = tokens[0];
    const t = raw0.replace(/\./g, "");
    if (raw0.includes(".")) return /^(?:US|UK|UN|EU|USA|USSR|UAE)$/.test(t);
    if (/^[\p{Lu}&]{2,5}$/u.test(t) && /\p{Lu}{2}/u.test(t)) return true;
    if (KNOWN_ACRONYMS.has(t.toUpperCase()) && isAllCaps(raw0)) return true;
    const m1 = ORG_RE.exec(raw0);
    return !!m1 && !ORG_WEAK.has(m1[0].replace(/^[\s,(\-]/, "").toLowerCase()) && /^\p{Lu}/u.test(raw0);
  }
  if (/^the\s/i.test(s)) return true;
  // "Department of State", "Centers for Disease Control"; but not "Charles de Gaulle"
  if (tokens.length >= 3 && /\s(?:of|for|on|in|für)\s/i.test(s)) return true;
  if (/\s&\s/.test(s)) return true;
  if (ORG_ADJ_RE.test(s)) return true;
  // Multiple all-caps acronym tokens ("NASA JPL", "WHO Europe")
  if (tokens.some((t) => /^\p{Lu}{3,}$/u.test(t) && (KNOWN_ACRONYMS.has(t) || ORG_ACRONYMS.has(t)))) {
    if (!isAllCaps(s)) return true;
  }
  const m = ORG_RE.exec(s);
  if (m) {
    const kw = m[0].replace(/^[\s,(\-]/, "").toLowerCase();
    if (!ORG_WEAK.has(kw)) return true;
    // weak keyword: need ≥3 words or the keyword not in the family-name slot of a 2-word name
    if (tokens.length >= 3) return true;
    if (tokens.length === 2 && /^(?:news|times|press|media|online|blog|group|team|records|daily|weekly|monthly|review|international|global|federal|library|office|service|club|church|studio)$/.test(kw)) {
      // "Fox News", "Asia Times", "Yale Press" — vs "Emily Post", "Tyra Banks"
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Single name
// ---------------------------------------------------------------------------

function splitParticleFamily(fam: string): { particle?: string; family: string } {
  const toks = fam.split(/\s+/);
  const parts: string[] = [];
  while (toks.length > 1 && PARTICLES.has(toks[0].toLowerCase()) && hasLower(toks[0]) && !hasUpper(toks[0].charAt(0))) {
    parts.push(toks.shift()!);
  }
  let family = toks.join(" ");
  // al-Rashid / d'Estaing as a particle glued to the family
  if (toks.length === 1) {
    const h = family.match(HYPHEN_PARTICLE);
    if (h && h[1] === h[1].toLowerCase()) {
      parts.push(h[1] + "-");
      family = family.slice(h[0].length);
    } else {
      const a = family.match(APOS_PARTICLE);
      if (a) {
        parts.push(family.slice(0, a[0].length));
        family = family.slice(a[0].length);
      }
    }
  }
  if (!parts.length) return { family };
  // Join: space between word particles, none after "-" / "'"
  let particle = "";
  for (const p of parts) particle += particle && !/[-'’]$/.test(particle) ? " " + p : p;
  return { particle, family };
}

function build(given: string | undefined, famRaw: string, suffix?: string): CslName {
  const { particle, family } = splitParticleFamily(famRaw.trim());
  const n: CslName = { family };
  const g = given ? normalizeGiven(given.trim()) : "";
  if (g) n.given = g;
  if (particle) n["non-dropping-particle"] = particle;
  if (suffix) n.suffix = suffix;
  return n;
}

/** Parse one personal or corporate name. */
export function parseName(raw: string): CslName {
  let s = stripDecorations(raw);
  if (!s) return { literal: raw.trim() };
  if (CJK_RE.test(s) && !/\s/.test(s)) return { literal: s };
  if (isOrganization(s)) return { literal: s };
  s = fixNameCase(s);

  // --- "Family, Given[, Suffix]" ---
  if (s.includes(",")) {
    const pieces = s.split(",").map((p) => p.trim()).filter(Boolean);
    let suffix: string | undefined;
    const rest: string[] = [];
    for (const p of pieces) {
      if (rest.length && isSuffixToken(p)) suffix = formatSuffix(p);
      else if (rest.length && isDegree(p)) continue;
      else rest.push(p);
    }
    if (rest.length === 1) return parseName(rest[0] + (suffix ? " " + suffix : ""));
    const famPart = rest[0];
    let givenPart = rest.slice(1).join(" ");
    // "Smith Jr., John"
    const famToks = famPart.split(/\s+/);
    if (famToks.length > 1 && isSuffixToken(famToks[famToks.length - 1])) {
      suffix = suffix ?? formatSuffix(famToks.pop()!);
    }
    // Trailing particles in the given part: "Gogh, Vincent van"
    const gt = givenPart.split(/\s+/);
    const trail: string[] = [];
    while (gt.length > 1 && PARTICLES.has(gt[gt.length - 1].toLowerCase()) && isAllLower(gt[gt.length - 1])) trail.unshift(gt.pop()!);
    givenPart = gt.join(" ");
    // PubMed-ish "Smith, JA"
    if (isPubmedInitials(givenPart) && givenPart.length > 1) givenPart = expandInitials(givenPart);
    return build(givenPart, [...trail, ...famToks].join(" "), suffix);
  }

  const tokens = s.split(/\s+/);
  let suffix: string | undefined;
  while (tokens.length > 2 && isSuffixToken(tokens[tokens.length - 1])) {
    suffix = formatSuffix(tokens.pop()!);
  }
  if (tokens.length === 1) return { literal: tokens[0] };

  // --- PubMed "Smith JA", "van der Berg AB", "Garcia-Lopez M" ---
  const last = tokens[tokens.length - 1];
  if (isPubmedInitials(last) && hasLower(tokens[0]) && !isInitial(tokens[0]) && s !== "Malcolm X") {
    const given = expandInitials(last);
    return build(given, tokens.slice(0, -1).join(" "), suffix);
  }

  // --- "Given [particles] Family" ---
  // Lowercase particle run in the middle (Vincent van Gogh, Charles de Gaulle, Oscar de la Hoya)
  for (let i = 1; i < tokens.length - 1; i++) {
    if (PARTICLES.has(tokens[i].toLowerCase()) && isAllLower(tokens[i])) {
      return build(tokens.slice(0, i).join(" "), tokens.slice(i).join(" "), suffix);
    }
  }
  // Glued lowercase prefix on the last token: Ahmed al-Rashid, Valéry Giscard d'Estaing
  // Capitalised particle before the last token: Martin Van Buren, Robert De Niro
  if (tokens.length >= 3 && CAP_PARTICLES.has(tokens[tokens.length - 2])) {
    return build(tokens.slice(0, -2).join(" "), tokens.slice(-2).join(" "), suffix);
  }
  return build(tokens.slice(0, -1).join(" "), last, suffix);
}

// ---------------------------------------------------------------------------
// Bylines & lists
// ---------------------------------------------------------------------------

/** Remove byline noise: "By", "Updated by", emails, handles, URLs, dates, role labels. */
export function cleanByline(raw: string): string {
  let s = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/[  -​]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  s = s.replace(/\S+@\S+\.\w+/g, " ");
  s = s.replace(/https?:\/\/\S+|www\.\S+/gi, " ");
  s = s.replace(/(^|[\s(,])@[\w.]+/g, "$1");
  s = s.replace(/\b(?:follow|email|e-mail|contact)\s+(?:me|him|her|them|the author)?\s*(?:on\s+\w+)?\b/gi, " ");
  s = s.replace(/\b(?:on\s+)?(?:twitter|x\.com|instagram|linkedin|facebook)\b/gi, " ");
  // Timestamps: "Updated 3:45 PM ET, Thu March 4, 2021", "Published 10:00 AM"
  s = s.replace(/\b(?:updated|published|posted|last updated|modified)\b:?\s*(?:on\s+)?(?:\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?\s*(?:[A-Z]{2,4})?,?\s*)?(?:(?:mon|tue|wed|thu|fri|sat|sun)\w*\.?,?\s*)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\.?\s+\d{1,2},?\s*\d{4})?/gi, (m) =>
    /\bby\b/i.test(m) ? m : " ",
  );
  s = s.replace(/\b\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?(?:\s*[A-Z]{2,4}\b)?/gi, " ");
  s = s.replace(/\s+/g, " ").trim();
  // Leading "By", "Written by", "Opinion by", "Updated by", "Story and photos by"
  s = s.replace(/^(?:[\p{L}'-]+\s+){0,3}?by:?\s+/iu, (m) => (/^by/i.test(m) || /\b(?:written|reported|posted|updated|story|words|text|photos?|photographs|edited|compiled|reviewed|checked|opinion|analysis|commentary|interview|video|illustrations?|and|column|review|essay|graphics|produced|research(?:ed)?)\b/i.test(m) ? "" : m));
  s = s.replace(/^(?:authors?|byline|written|contributors?)\s*:\s*/i, "");
  // "Jane Doe for The Guardian" → "Jane Doe"
  s = s.replace(/^(.+?)\s+for\s+(?:the\s+)?\p{Lu}[\s\S]*$/u, (m, left: string) => (isOrganization(left.trim()) || isOrganization(m) && left.split(/\s+/).length < 2 ? m : left));
  // Role after a dash: "Jane Doe - Staff Writer", "Jane Doe — CNN"
  s = s.replace(/\s+[–—]\s+.*$/, (m) => {
    const tail = m.replace(/^\s+[–—]\s+/, "").trim();
    return ROLE_RE.test(tail) || NOISE_EXACT.test(tail) || isOrganization(tail) ? "" : m;
  });
  return s.replace(/^[\s,;:|·•–—-]+|[\s,;:|·•–—-]+$/g, "").replace(/\s+/g, " ").trim();
}

function isNoise(piece: string): boolean {
  const p = piece.replace(/[.:]+$/, "").trim();
  if (!p) return true;
  if (NOISE_EXACT.test(p)) return true;
  if (ROLE_RE.test(p) && p.split(/\s+/).length <= 5) return true;
  if (/\bstaff\b/i.test(p) && p.split(/\s+/).length <= 3) return true; // "Times Staff", "Reuters Staff"
  if (/^(?:updated|published|posted)\b/i.test(p)) return true;
  if (/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d/i.test(p)) return true; // dates
  if (/^\d+\s+(?:min|minute|hour|day)s?\b/i.test(p)) return true;
  if (/^(?:\d+\s*)?min(?:ute)?s?\s+read$/i.test(p)) return true;
  return false;
}

/** Likely a news-outlet / affiliation tag after a person ("Jane Doe, CNN"). */
function isAffiliation(piece: string): boolean {
  const p = piece.trim();
  if (/^\p{Lu}{2,6}(?:\s|$)/u.test(p.replace(/[.&]/g, ""))) return true; // CNN, AP, BBC, "CNN Business"
  return /\b(?:news|times|post|press|reuters|bloomberg|associated press|journal|magazine|herald|tribune|guardian|telegraph|gazette|wire|media|daily|weekly|chronicle|observer|independent|economist|insider|today|online|radio|television|tv)\b/i.test(p);
}

const tokenCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** A piece that is clearly a complete "First Last" (≥2 name tokens), not "Last" or a given name. */
function isFullNamePiece(p: string): boolean {
  if (isOrganization(p)) return true;
  const toks = p.split(/\s+/).filter(Boolean);
  if (toks.length < 2) return false;
  // "van Gogh" / "de la Cruz" — a family name with particles
  if (toks.slice(0, -1).every((t) => PARTICLES.has(t.toLowerCase()) && isAllLower(t))) return false;
  // "J. R." / "J.R.R." — initials only: a given name
  if (toks.every((t) => isInitial(t))) return false;
  // "John Paul" — could be a given name; treated as full name only by the caller's global decision
  return true;
}

/** Split a list chunk (no "and"/";") on commas into names, resolving "Last, First" vs "First Last". */
function splitCommaChunk(chunk: string, out: string[]): void {
  let pieces = chunk.split(",").map((p) => p.trim()).filter(Boolean);
  // Drop degrees, attach suffixes to previous piece
  const merged: string[] = [];
  for (const p of pieces) {
    if (merged.length && isDegree(p)) continue;
    if (merged.length && isSuffixToken(p)) {
      merged[merged.length - 1] += ", " + p;
      continue;
    }
    if (isNoise(p)) continue;
    merged.push(p);
  }
  pieces = merged;
  if (pieces.length <= 1) {
    out.push(...pieces);
    return;
  }
  const bare = (p: string) => p.replace(/,\s*(?:jr\.?|sr\.?|ii|iii|iv)$/i, "");
  // PubMed style: every piece "Family INITIALS"
  const pubmed = pieces.every((p) => {
    const t = bare(p).split(/\s+/);
    return t.length >= 2 && isPubmedInitials(t[t.length - 1]) && hasLower(t[0]);
  });
  if (pubmed) {
    out.push(...pieces);
    return;
  }
  // Organizations are standalone; work on runs of person pieces between them.
  const allFull = pieces.every((p) => isFullNamePiece(bare(p)));
  if (allFull) {
    // "John Smith, Jane Doe" — but "Smith, John Paul" (2 pieces, first is single token) is handled below
    out.push(...pieces);
    return;
  }
  // Pairing mode: Family, Given, Family, Given ...
  let i = 0;
  while (i < pieces.length) {
    const p = pieces[i];
    if (isOrganization(bare(p))) {
      out.push(p);
      i++;
      continue;
    }
    const next = pieces[i + 1];
    if (next === undefined) {
      out.push(p);
      i++;
      continue;
    }
    // "John Smith, Doe, Jane": a full name followed by more pieces where this one can stand alone
    if (isFullNamePiece(bare(p)) && !(tokenCount(bare(next)) >= 1 && pieces.length === 2)) {
      if (isOrganization(bare(next)) || i + 2 < pieces.length || isFullNamePiece(bare(next))) {
        out.push(p);
        i++;
        continue;
      }
    }
    if (isOrganization(bare(next)) && !isInitial(bare(next))) {
      out.push(p);
      i++;
      continue;
    }
    // Pair family + given; carry a suffix from either piece
    const sfxM = next.match(/,\s*(jr\.?|sr\.?|ii|iii|iv)$/i) || p.match(/,\s*(jr\.?|sr\.?|ii|iii|iv)$/i);
    out.push(`${bare(p)}, ${bare(next)}${sfxM ? ", " + sfxM[1] : ""}`);
    i += 2;
  }
}

/** Split a name list string into individual name strings. */
export function splitNameList(raw: string): string[] {
  const s = cleanByline(raw);
  if (!s) return [];
  // Segment on strong separators: ; | / • · newline
  const segments = s.split(/\s*(?:;|\||•|·|\n|\s\/\s)\s*/).map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const seg0 of segments) {
    const seg = cleanByline(seg0);
    if (!seg || isNoise(seg)) continue;
    if (isOrganization(seg) && !/,/.test(seg)) {
      // Keep "Centers for Disease Control and Prevention", "Bill & Melinda Gates Foundation" whole,
      // but split "Jane Doe and World Health Organization" / "John Smith & Jane Doe".
      const parts = seg.split(/\s+(?:and|with)\s+|\s*&\s*/).map((x) => x.trim()).filter(Boolean);
      const someFragment = parts.some((x) => !isOrganization(x) && tokenCount(x) < 2);
      if (parts.length === 1 || someFragment) {
        out.push(seg);
        continue;
      }
    }
    // Split on "and", "&", "with" (not inside organizations like "Johnson & Johnson")
    const chunks = seg
      .split(/\s*,?\s+(?:and|with)\s+|\s*,?\s*&\s*|\s*,?\s+(?:et|und|y|e)\s+(?=\p{Lu})/u)
      .map((x) => x.trim())
      .filter(Boolean);
    for (const c of chunks) splitCommaChunk(c, out);
  }
  return out;
}

function nameKey(n: CslName): string {
  const norm = (x?: string) => stripDiacritics(x ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  if (n.literal) return "L:" + norm(n.literal);
  return "P:" + norm((n["non-dropping-particle"] ?? "") + (n.family ?? ""));
}

function givenCompatible(a?: string, b?: string): boolean {
  if (!a || !b) return true;
  const ta = stripDiacritics(a).toLowerCase().split(/[\s.\-]+/).filter(Boolean);
  const tb = stripDiacritics(b).toLowerCase().split(/[\s.\-]+/).filter(Boolean);
  const n = Math.min(ta.length, tb.length);
  for (let i = 0; i < n; i++) {
    const x = ta[i], y = tb[i];
    if (x === y) continue;
    if ((x.length === 1 && y.startsWith(x)) || (y.length === 1 && x.startsWith(y))) continue;
    return false;
  }
  return true;
}

/** Remove duplicate names, keeping the first position and the fullest form ("J. Smith" + "John Smith"). */
export function dedupeNames(names: CslName[]): CslName[] {
  const out: CslName[] = [];
  const keys: string[] = []; // nameKey of each kept name
  for (const n of names) {
    if (!n || (!n.literal && !n.family && !n.given)) continue;
    const k = nameKey(n);
    let idx = -1;
    for (let i = 0; i < out.length && idx < 0; i++) {
      if (keys[i] === k && (k.startsWith("L:") || givenCompatible(out[i].given, n.given))) idx = i;
    }
    if (idx < 0) {
      out.push(n);
      keys.push(k);
      continue;
    }
    const o = out[idx];
    if ((n.given ?? "").replace(/[.\s]/g, "").length > (o.given ?? "").replace(/[.\s]/g, "").length) {
      out[idx] = { ...o, ...n };
      keys[idx] = nameKey(out[idx]);
    }
  }
  return out;
}

export type ParseNamesOptions = {
  /** Drop news-outlet affiliations that follow a person ("Jane Doe, CNN"). Default true. */
  dropAffiliations?: boolean;
};

/** Parse a list of names (string with separators, or an array of name strings). */
export function parseNames(raw: string | string[], opts: ParseNamesOptions = {}): CslName[] {
  const dropAff = opts.dropAffiliations ?? true;
  const strings = Array.isArray(raw) ? raw.flatMap((r) => (typeof r === "string" ? splitNameList(r) : [])) : splitNameList(raw);
  const parsed: { n: CslName; src: string }[] = [];
  for (const s of strings) {
    if (isNoise(s)) continue;
    const n = parseName(s);
    if (n.literal !== undefined && !n.literal.trim()) continue;
    if (n.literal && isNoise(n.literal)) continue;
    parsed.push({ n, src: s });
  }
  let names = parsed;
  const persons = names.filter((x) => !x.n.literal || !isOrganization(x.n.literal));
  if (dropAff && persons.length > 0 && persons.length < names.length) {
    names = names.filter((x) => !(x.n.literal && isOrganization(x.n.literal) && isAffiliation(x.n.literal)));
  }
  return dedupeNames(names.map((x) => x.n));
}

/** Display form: "Vincent van Gogh", "Martin Luther King Jr.", or the literal. */
export function formatName(n: CslName, order: "given-first" | "family-first" = "given-first"): string {
  if (n.literal) return n.literal;
  const fam = [n["non-dropping-particle"], n.family].filter(Boolean).join(n["non-dropping-particle"] && /[-'’]$/.test(n["non-dropping-particle"]) ? "" : " ");
  if (order === "family-first") {
    const given = [n.given, n["dropping-particle"]].filter(Boolean).join(" ");
    return [fam, given, n.suffix].filter(Boolean).join(", ");
  }
  return [n.given, n["dropping-particle"], fam, n.suffix].filter(Boolean).join(" ");
}
