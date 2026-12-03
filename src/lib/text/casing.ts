/**
 * Title case (APA 7, Chicago 17/18, MLA 9) and sentence case conversion.
 *
 * Words that look deliberately cased are never touched: acronyms ("NASA", "U.S."),
 * mixed case ("iPhone", "McDonald", "LaTeX"), words with digits ("COVID-19", "3D"),
 * URLs/emails, and anything inside CSL's <span class="nocase">…</span>.
 *
 * Sentence case needs to tell proper nouns from ordinary words. A capitalized word is
 * lowercased only when it is a common English word (common-words.ts, ~9k words plus
 * inflections) and not part of a known proper phrase ("United States", "Harvard University").
 */
import { COMMON_WORDS_RAW } from "./common-words";

export type TitleCaseRules = "apa" | "chicago" | "mla";

// ---------------------------------------------------------------------------
// Word lists
// ---------------------------------------------------------------------------

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

let commonCache: Set<string> | undefined;
function commonSet(): Set<string> {
  if (!commonCache) {
    commonCache = set(COMMON_WORDS_RAW);
    for (const w of EXTRA_COMMON) commonCache.add(w);
  }
  return commonCache;
}

/** Modern vocabulary missing from the 1934-era web2 dictionary. */
const EXTRA_COMMON = set(
  "app online offline email website webpage blog blogger vlog podcast smartphone selfie hashtag tweet meme " +
    "chatbot cyber cybersecurity cyberbullying startup crowdfunding crowdsourcing livestream download upload " +
    "dataset datasets metadata database software hardware firmware malware spyware ransomware algorithm " +
    "pandemic lockdown vaccine biomarker biomarkers genomics proteomics microbiome nanoparticle nanoparticles " +
    "healthcare telehealth telemedicine wellbeing well-being workforce stakeholder stakeholders"
);

const ARTICLES = set("a an the");

/** APA 7: articles, short (≤3 letters) conjunctions and prepositions. */
const APA_MINOR = set("a an the and as but for if nor or so yet at by in of off on per to up via vs v");

/** Prepositions (Chicago and MLA lowercase all of them, regardless of length). */
const PREPOSITIONS = set(
  "about above across after against along alongside amid amidst among amongst around as at atop before " +
    "behind below beneath beside besides between beyond by circa despite during except for from in inside " +
    "into minus near of off on onto outside over per since than through throughout till to toward towards " +
    "under underneath unlike until unto up upon versus via vs v with within without amongst onto"
);
const CHICAGO_MINOR = new Set([...ARTICLES, ...PREPOSITIONS, "and", "but", "for", "or", "nor", "as", "to"]);
const MLA_MINOR = new Set([...ARTICLES, ...PREPOSITIONS, "and", "but", "for", "or", "nor", "so", "yet", "as", "to"]);

/** Prefixes whose following hyphenated element Chicago lowercases ("Anti-inflammatory"). */
const CHICAGO_PREFIXES = set("anti co counter de extra inter intra macro micro mid mini multi non over para post pre pro pseudo re semi sub super trans ultra un under");

/** Abbreviations whose trailing period does not end a sentence. */
const ABBREVIATIONS = set("vs v etc al st dr mr mrs ms prof no vol eg ie e.g i.e u.s u.k inc jr sr co ltd fig approx ca cf ed eds pp p");

/**
 * Acronyms/initialisms restored when fixing ALL-CAPS text. Keys are upper case;
 * values are the canonical spelling.
 */
export const KNOWN_ACRONYMS: Map<string, string> = (() => {
  const m = new Map<string, string>();
  const plain =
    "AI ML NLP LLM GPU CPU TPU API APIS SDK URL HTML CSS XML JSON SQL PDF HTTP HTTPS IOT IT ICT VR AR 3D 2D GPS " +
    "RFID LED LCD USB WIFI CAD CRISPR DNA RNA HIV AIDS SARS MERS COVID COVID-19 SARS-COV-2 H1N1 HPV HCV HBV TB " +
    "MRI CT PET ECG EKG EEG ICU ADHD PTSD OCD ASD BMI HDL LDL ATP GDP GNP R&D CEO CFO CTO HR " +
    "USA US UK EU UN UAE USSR NATO NASA ESA FBI CIA NSA NIH NSF CDC FDA EPA WHO UNESCO UNICEF IMF OECD WTO NHS " +
    "IEEE ACM APA MLA AMA BBC CNN NPR PBS NBC CBS ABC MIT UCLA NYU LGBT LGBTQ LGBTQ+ STEM K-12 PCR " +
    "II III IV VI VII VIII IX XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI WWI WWII " +
    "NGO NGOS SME SMES EV EVS CO2 CO₂ UV IR NMR XRD SEM TEM AFM FET MOSFET CMOS LTE 5G 4G MIMO OFDM " +
    "SVM CNN RNN LSTM GAN GANS BERT GPT IQ EQ PH.D MBA MD BC AD BCE CE";
  for (const w of plain.split(/\s+/)) m.set(w, w);
  const special: [string, string][] = [
    ["MRNA", "mRNA"], ["SIRNA", "siRNA"], ["MIRNA", "miRNA"], ["LNCRNA", "lncRNA"], ["CDNA", "cDNA"],
    ["RRNA", "rRNA"], ["TRNA", "tRNA"], ["MTDNA", "mtDNA"], ["PH", "pH"], ["IPHONE", "iPhone"], ["IPAD", "iPad"],
    ["IOS", "iOS"], ["EBAY", "eBay"], ["YOUTUBE", "YouTube"], ["LINKEDIN", "LinkedIn"], ["PHD", "PhD"],
    ["SARS-COV-2", "SARS-CoV-2"], ["SARS-COV", "SARS-CoV"], ["MCDONALD'S", "McDonald's"], ["TIKTOK", "TikTok"],
    ["WIFI", "Wi-Fi"], ["WI-FI", "Wi-Fi"], ["ECOLI", "E. coli"], ["MATLAB", "MATLAB"], ["LATEX", "LaTeX"],
    ["GITHUB", "GitHub"], ["JAVASCRIPT", "JavaScript"], ["OPENAI", "OpenAI"], ["CHATGPT", "ChatGPT"],
    ["DEEPMIND", "DeepMind"], ["POWERPOINT", "PowerPoint"], ["IPOD", "iPod"], ["CAS9", "Cas9"], ["CAS12", "Cas12"], ["CAS13", "Cas13"], ["ETAL", "et al"],
  ];
  for (const [k, v] of special) m.set(k, v);
  return m;
})();

/**
 * Proper nouns re-capitalized when the input carried no case information
 * (ALL CAPS or all lowercase): continents, countries, US states, major cities,
 * nationalities, languages, religions, months and weekdays.
 */
const PROPER_NOUNS_RAW =
  "Africa Antarctica Asia Australia Europe America Americas Arctic Atlantic Pacific Mediterranean Caribbean Eurasia Oceania " +
  "Afghanistan Albania Algeria Angola Argentina Armenia Austria Azerbaijan Bahamas Bahrain Bangladesh Barbados Belarus Belgium Belize Benin Bhutan Bolivia Bosnia Botswana Brazil Brunei Bulgaria Burundi Cambodia Cameroon Canada Chad Chile China Colombia Congo Croatia Cuba Cyprus Czechia Denmark Djibouti Dominica Ecuador Egypt Eritrea Estonia Eswatini Ethiopia Fiji Finland France Gabon Gambia Georgia Germany Ghana Greece Grenada Guatemala Guinea Guyana Haiti Honduras Hungary Iceland India Indonesia Iran Iraq Ireland Israel Italy Jamaica Japan Jordan Kazakhstan Kenya Kiribati Korea Kosovo Kuwait Kyrgyzstan Laos Latvia Lebanon Lesotho Liberia Libya Liechtenstein Lithuania Luxembourg Madagascar Malawi Malaysia Maldives Mali Malta Mauritania Mauritius Mexico Micronesia Moldova Monaco Mongolia Montenegro Morocco Mozambique Myanmar Namibia Nauru Nepal Netherlands Nicaragua Niger Nigeria Norway Oman Pakistan Palau Palestine Panama Paraguay Peru Philippines Poland Portugal Qatar Romania Russia Rwanda Samoa Senegal Serbia Seychelles Singapore Slovakia Slovenia Somalia Spain Sudan Suriname Sweden Switzerland Syria Taiwan Tajikistan Tanzania Thailand Togo Tonga Tunisia Turkey Turkmenistan Tuvalu Uganda Ukraine Uruguay Uzbekistan Vanuatu Vatican Venezuela Vietnam Yemen Zambia Zimbabwe Scotland Wales England Britain Hawaii Alaska Greenland Tibet Kashmir Siberia Scandinavia Balkans Sahara Saharan Himalayas Amazon " +
  "Alabama Arizona Arkansas California Colorado Connecticut Delaware Florida Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada Ohio Oklahoma Oregon Pennsylvania Tennessee Texas Utah Vermont Virginia Washington Wisconsin Wyoming Carolina Dakota " +
  "London Paris Berlin Madrid Rome Moscow Beijing Shanghai Tokyo Delhi Mumbai Chicago Boston Toronto Sydney Melbourne Cairo Lagos Nairobi Istanbul Seoul Singapore Dubai Vienna Prague Amsterdam Brussels Dublin Edinburgh Oxford Cambridge Harvard Stanford Yale Princeton Berkeley Hollywood Manhattan Brooklyn Jerusalem Athens Lisbon Stockholm Oslo Copenhagen Helsinki Warsaw Budapest Kyiv Kiev Baghdad Tehran Karachi Dhaka Bangkok Jakarta Manila Hanoi " +
  "African American Asian Australian European British English Scottish Irish Welsh French German Dutch Spanish Portuguese Italian Greek Roman Latin Russian Polish Czech Hungarian Ukrainian Swedish Norwegian Danish Finnish Icelandic Turkish Arab Arabic Persian Iranian Iraqi Israeli Jewish Hebrew Yiddish Indian Hindi Urdu Bengali Punjabi Tamil Pakistani Chinese Mandarin Cantonese Japanese Korean Vietnamese Thai Filipino Indonesian Malay Mexican Brazilian Argentine Canadian Cuban Nigerian Kenyan Egyptian Ethiopian Swahili Zulu Hispanic Latino Latina Latinx Caucasian Anglo Saxon Celtic Nordic Slavic Soviet Byzantine Ottoman Victorian Elizabethan Georgian Edwardian Napoleonic Confucian Marxist Marxism Darwinian Freudian Bayesian Gaussian Newtonian Euclidean Cartesian Boolean Kantian Hegelian Keynesian Shakespearean Socratic Platonic Aristotelian Christian Christianity Catholic Catholicism Protestant Orthodox Muslim Islam Islamic Buddhist Buddhism Hindu Hinduism Sikh Jew Judaism Mormon Quaker Bible Quran Koran Torah God Jesus Christ Allah Buddha " +
  "January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday Christmas Easter Ramadan Hanukkah Thanksgiving Halloween " +
  "Internet Facebook Twitter Instagram Google Microsoft Amazon Apple Netflix Wikipedia Reddit Snapchat WhatsApp Spotify Tesla Uber Airbnb Android Windows Linux Python Java Excel Medicare Medicaid Obamacare Brexit Olympics Nobel Pulitzer Oscar Grammy";

let properCache: Map<string, string> | undefined;
function properNouns(): Map<string, string> {
  if (!properCache) {
    properCache = new Map();
    for (const w of PROPER_NOUNS_RAW.split(/\s+/)) if (w) properCache.set(w.toLowerCase(), w);
  }
  return properCache;
}

/** In all-caps/all-lowercase input, "may", "march", "august", "china", "turkey", "jordan"... are too ambiguous to recapitalize. */
const AMBIGUOUS_PROPER = set("may march august china turkey jordan georgia chad niger guinea amazon apple windows python java excel oscar god internet");

/** Proper-noun spellings that, capitalized mid-title, are still more likely ordinary words. */
const COMMON_DESPITE_PROPER = set("may march august windows excel oscar amazon apple");

/** Technical-vocabulary endings: an unknown word ending like this is almost certainly not a name. */
const COMMON_SUFFIX = /(ations?|itions?|izations?|isations?|ologies|ology|ological|ologically|ectomy|itis|osis|oses|ases?|nesses|ness|ments?|ities|ity|ives?|ous|ously|ables?|ibles?|ically|ical|izing|ized?|ising|ised|ylation|ogenesis|otherapy|ography|ographic|ometry|ometric|ocytes?|emia|aemia|opathy|opathies|oids?|edly|fully|lessly|less|wise|ships?|hoods?|ality|ional|ionally)$/;

/** Words recognised by stemming that are nonetheless proper nouns. */
const NOT_COMMON = set("wales james charles hughes jones williams davies harris hopkins adams roberts edwards rogers parsons hastings andrews");

/** Multi-word proper names made of otherwise common words. */
const PROPER_PHRASES: string[][] = [
  "united states", "united kingdom", "united nations", "united arab emirates", "new york", "new zealand",
  "new jersey", "new mexico", "new hampshire", "new england", "new orleans", "new delhi", "new deal",
  "new testament", "old testament", "south africa", "south korea", "north korea", "north america",
  "south america", "central america", "latin america", "middle east", "far east", "east asia", "southeast asia",
  "world war", "world bank", "world health organization", "world trade organization", "white house",
  "supreme court", "great britain", "great depression", "great recession", "great lakes", "cold war",
  "civil war", "hong kong", "sri lanka", "los angeles", "san francisco", "san diego", "las vegas",
  "wall street", "silicon valley", "european union", "black death", "middle ages", "dark ages",
  "ivy league", "nobel prize", "holy see", "red cross", "red sea", "dead sea", "black sea", "north sea",
  "baltic sea", "persian gulf", "rocky mountains", "west bank", "gaza strip", "puerto rico", "costa rica",
  "el salvador", "saudi arabia", "ivory coast", "west indies", "industrial revolution", "french revolution",
  "american revolution", "big ten", "native american", "native americans", "first nations", "black lives matter",
  "me too", "pacific northwest", "deep south", "midwest", "new world", "old world", "third reich",
  "federal reserve", "pentagon", "capitol hill", "downing street", "tiananmen square", "arab spring",
].map((p) => p.split(" "));

/** PROPER_PHRASES keyed by their first word. */
const PHRASES_BY_FIRST = new Map<string, string[][]>();
for (const ph of PROPER_PHRASES) {
  const list = PHRASES_BY_FIRST.get(ph[0]);
  if (list) list.push(ph);
  else PHRASES_BY_FIRST.set(ph[0], [ph]);
}

/** Directional/locational modifiers that are part of a proper name when followed by one ("South Asian"). */
const PLACE_MODIFIERS = set("north south east west northern southern eastern western central northeast northwest southeast southwest northeastern northwestern southeastern southwestern upper lower greater saint st san santa sub-saharan");

/** Nouns that form part of a proper name next to a proper noun ("Harvard University", "University of Michigan"). */
const INSTITUTION_NOUNS = set(
  "university universities college institute institution school academy hospital clinic foundation society association " +
    "company corporation corp inc council committee commission agency department ministry bureau office board " +
    "court party church cathedral temple museum library gallery center centre river lake lakes mountain mountains mount ocean sea bay gulf " +
    "island islands county city state province republic kingdom empire dynasty street avenue park valley canyon desert " +
    "prize award act treaty accord war revolution army navy press times post journal review news airlines bank fund " +
    "group laboratory laboratories observatory station network project program programme initiative"
);
const CHAIN_CONNECTORS = set("of the and for on de");

function stems(w: string): string[] {
  const out: string[] = [];
  const n = w.length;
  if (w.endsWith("ies")) out.push(w.slice(0, -3) + "y");
  if (w.endsWith("es")) out.push(w.slice(0, -2));
  if (w.endsWith("s")) out.push(w.slice(0, -1));
  if (w.endsWith("ed")) out.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith("ied")) out.push(w.slice(0, -3) + "y");
  if (w.endsWith("ing")) out.push(w.slice(0, -3), w.slice(0, -3) + "e");
  if (n > 4 && w.endsWith("ing") && w[n - 4] === w[n - 5]) out.push(w.slice(0, -4));
  if (n > 4 && w.endsWith("ed") && w[n - 3] === w[n - 4]) out.push(w.slice(0, -3));
  if (w.endsWith("ly")) out.push(w.slice(0, -2));
  if (w.endsWith("ers")) out.push(w.slice(0, -3));
  return out.filter((s) => s.length >= 2);
}

const commonWordMemo = new Map<string, boolean>();

/** True if `word` (any case) is an ordinary English word (so a capital on it is not meaningful). */
export function isCommonWord(word: string): boolean {
  let hit = commonWordMemo.get(word);
  if (hit === undefined) {
    if (commonWordMemo.size >= 20000) commonWordMemo.clear();
    commonWordMemo.set(word, (hit = checkCommonWord(word)));
  }
  return hit;
}

function checkCommonWord(word: string): boolean {
  let w = word.toLowerCase().replace(/[’']s?$/, "");
  w = w.replace(/^[^a-z]+|[^a-z]+$/g, "");
  if (!w || NOT_COMMON.has(w) || (properNouns().has(w) && !COMMON_DESPITE_PROPER.has(w))) return false;
  const cs = commonSet();
  const seen = new Set<string>();
  const walk = (x: string, depth: number): boolean => {
    if (cs.has(x)) return true;
    if (depth >= 3) return false;
    for (const s of stems(x)) {
      if (seen.has(s)) continue;
      seen.add(s);
      if (walk(s, depth + 1)) return true;
    }
    return false;
  };
  if (walk(w, 0)) return true;
  if (stems(w).some((x) => properNouns().has(x))) return false;
  return w.length >= 7 && COMMON_SUFFIX.test(w);
}

// ---------------------------------------------------------------------------
// Character helpers (Unicode-aware without \p{} so we can target ES2017)
// ---------------------------------------------------------------------------

const isUpperCh = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
const isLowerCh = (c: string) => c !== c.toUpperCase() && c === c.toLowerCase();
const isLetter = (c: string) => c.toLowerCase() !== c.toUpperCase();
const isDigit = (c: string) => c >= "0" && c <= "9";
const isAlnum = (c: string) => isLetter(c) || isDigit(c);

function letters(s: string): string {
  let o = "";
  for (const c of s) if (isLetter(c)) o += c;
  return o;
}

function capitalize(w: string): string {
  for (let i = 0; i < w.length; i++) {
    if (isLetter(w[i])) return w.slice(0, i) + w[i].toUpperCase() + w.slice(i + 1);
  }
  return w;
}

/** "Word" or "Word's": first letter upper, the rest lower. */
function isCapitalized(w: string): boolean {
  const l = letters(w);
  if (!l || !isUpperCh(l[0])) return false;
  for (let i = 1; i < l.length; i++) if (!isLowerCh(l[i])) return false;
  return true;
}

function isAllLower(w: string): boolean {
  const l = letters(w);
  return l.length > 0 && l === l.toLowerCase();
}

/** Upper-case letters ≥2 and no lower case: "NASA", "U.S.", "AT&T". */
function isAcronym(w: string): boolean {
  const l = letters(w);
  return l.length >= 2 && l === l.toUpperCase() && l !== l.toLowerCase();
}

/** Capital after the first letter alongside lower case letters: "iPhone", "McDonald", "LaTeX". */
function hasInnerCap(w: string): boolean {
  const l = letters(w);
  if (l.length < 2) return false;
  let lower = false, innerUpper = false;
  for (let i = 0; i < l.length; i++) {
    if (isLowerCh(l[i])) lower = true;
    else if (i > 0 && isUpperCh(l[i])) innerUpper = true;
  }
  return lower && innerUpper;
}

function hasDigit(w: string): boolean {
  for (const c of w) if (isDigit(c)) return true;
  return false;
}

function isUrlish(w: string): boolean {
  return /:\/\/|^www\.|@|\.(com|org|net|edu|gov|io|ai|co|uk|de)(\/|$)/i.test(w);
}

/** Words whose case must never be changed. */
function isProtected(w: string): boolean {
  if (w === "I" || /^I['’](m|ve|ll|d)$/.test(w)) return true;
  return hasDigit(w) || isUrlish(w) || isAcronym(w) || hasInnerCap(w);
}

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

type Tok = {
  /** Raw text: whitespace, an HTML tag, or a chunk. */
  raw: string;
  kind: "ws" | "tag" | "word" | "punct";
  pre: string;
  core: string;
  post: string;
  nocase: boolean;
};

const DASH_TOKENS = new Set(["—", "–", "-", "--", "―", "|"]);

function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  const re = /<[^>]*>|\s+|[—―]|[^\s<—―]+/g;
  let m: RegExpExecArray | null;
  let nocaseDepth = 0;
  const spanStack: boolean[] = [];
  while ((m = re.exec(s))) {
    const raw = m[0];
    if (raw[0] === "<") {
      if (/^<span\b/i.test(raw)) {
        const nc = /class\s*=\s*["']?nocase/i.test(raw);
        spanStack.push(nc);
        if (nc) nocaseDepth++;
      } else if (/^<\/span/i.test(raw)) {
        if (spanStack.pop()) nocaseDepth--;
      }
      toks.push({ raw, kind: "tag", pre: "", core: "", post: "", nocase: nocaseDepth > 0 });
      continue;
    }
    if (/^\s/.test(raw)) {
      toks.push({ raw, kind: "ws", pre: "", core: "", post: "", nocase: false });
      continue;
    }
    let a = 0, b = raw.length;
    while (a < b && !isAlnum(raw[a])) a++;
    while (b > a && !isAlnum(raw[b - 1])) b--;
    if (a >= b) {
      toks.push({ raw, kind: "punct", pre: raw, core: "", post: "", nocase: nocaseDepth > 0 });
      continue;
    }
    const pre = raw.slice(0, a);
    let core = raw.slice(a, b), post = raw.slice(b);
    // Keep the final period of initialisms with the word ("U.S." not "U.S" + ".").
    if (post.startsWith(".") && /^([A-Za-z]\.)+[A-Za-z]$/.test(core)) {
      core += ".";
      post = post.slice(1);
    }
    toks.push({ raw, kind: "word", pre, core, post, nocase: nocaseDepth > 0 });
  }
  return toks;
}

/** Does the text between word i-1 and word i end a clause (colon, ?, !, em dash, sentence period)? */
function endsClause(prev: Tok | undefined, between: Tok[]): boolean {
  for (const t of between) {
    if (t.kind === "punct" && (DASH_TOKENS.has(t.raw) || /[:?!.;]$/.test(t.raw))) return true;
  }
  if (!prev) return false;
  const p = prev.post;
  if (/[:?!—–]["'”’)]*$/.test(p)) return true;
  if (/\.["'”’)]*$/.test(p)) {
    const c = prev.core.toLowerCase().replace(/\.$/, "");
    if (letters(prev.core).length === 1 || ABBREVIATIONS.has(c)) return false;
    return true;
  }
  return false;
}

type WordInfo = { tok: Tok; start: boolean; last: boolean };

function wordInfos(toks: Tok[]): WordInfo[] {
  const out: WordInfo[] = [];
  let prev: Tok | undefined;
  let between: Tok[] = [];
  for (const t of toks) {
    if (t.kind !== "word") {
      if (t.kind === "punct") between.push(t);
      continue;
    }
    out.push({ tok: t, start: !prev || endsClause(prev, between), last: false });
    prev = t;
    between = [];
  }
  for (let i = 0; i < out.length; i++) {
    if (i === out.length - 1 || out[i + 1].start) out[i].last = true;
  }
  return out;
}

function render(toks: Tok[]): string {
  return toks.map((t) => (t.kind === "word" ? t.pre + t.core + t.post : t.raw)).join("");
}

// ---------------------------------------------------------------------------
// Shouting
// ---------------------------------------------------------------------------

/** True if `s` is written in ALL CAPS (ignoring short acronym-only strings). */
export function isShouting(s: string): boolean {
  if (!s) return false;
  const text = s.replace(/<[^>]*>/g, "");
  let up = 0, low = 0;
  for (const c of text) {
    if (isUpperCh(c)) up++;
    else if (isLowerCh(c)) low++;
  }
  if (up < 6 || low > up * 0.05) return false;
  const words = text.split(/\s+/).filter((w) => letters(w).length > 0);
  if (words.length === 1 && KNOWN_ACRONYMS.has(words[0].replace(/[^\w-]/g, "").toUpperCase())) return false;
  return true;
}

const ROMAN = /^(II|III|IV|VI|VII|VIII|IX|XI|XII|XIII|XIV|XV|XVI|XVII|XVIII|XIX|XX|XXI)$/;

/** Lowercase an all-caps word unless it's a known acronym; returns [word, keepAsIs]. */
function deshoutWord(core: string): [string, boolean] {
  const up = core.toUpperCase();
  const known = KNOWN_ACRONYMS.get(up);
  if (known) return [known, true];
  if (up === "I") return ["I", true];
  if (ROMAN.test(up)) return [up, true];
  if (/^[A-Z](\.[A-Z])+\.?$/.test(core)) return [core, true]; // U.S., U.K.
  if (/^\d+(ST|ND|RD|TH|S)$/.test(up)) return [core.toLowerCase(), true]; // 21ST, 1990S
  for (const sep of ["/", "-"]) {
    if (core.includes(sep)) {
      const parts = core.split(sep).map((p) => deshoutWord(p));
      return [parts.map((p) => p[0]).join(sep), parts.every((p) => p[1])];
    }
  }
  if (hasDigit(core)) return [core, true];
  if (/^[A-Z]+['’]S$/.test(core)) {
    const base = core.slice(0, -2);
    const k = KNOWN_ACRONYMS.get(base);
    if (k) return [k + core.slice(-2, -1) + "s", true];
  }
  return [core.toLowerCase(), false];
}

/**
 * Lowercase case-less input word by word, re-capitalising known proper nouns
 * (countries, languages, months…) and restoring known acronyms.
 */
function normalizeCaseless(toks: Tok[], shouting: boolean): Set<Tok> {
  const keep = new Set<Tok>();
  for (const t of toks) {
    if (t.kind !== "word" || t.nocase) continue;
    if (shouting) {
      if (letters(t.core) !== letters(t.core).toUpperCase()) { keep.add(t); continue; } // pH, mRNA
      const [w, k] = deshoutWord(t.core);
      t.core = w;
      if (k) { keep.add(t); continue; }
    }
    t.core = t.core
      .split("-")
      .map((p) => {
        const base = p.toLowerCase().replace(/['’]s$/, "");
        const proper = properNouns().get(base);
        if (proper && !AMBIGUOUS_PROPER.has(base)) return proper + p.slice(base.length);
        return p;
      })
      .join("-");
  }
  return keep;
}

// ---------------------------------------------------------------------------
// Title case
// ---------------------------------------------------------------------------

function minorSet(rules: TitleCaseRules): Set<string> {
  return rules === "apa" ? APA_MINOR : rules === "mla" ? MLA_MINOR : CHICAGO_MINOR;
}

/**
 * Convert to headline-style title case.
 *
 * - APA 7: capitalize words of 4+ letters and all major words; lowercase articles and
 *   conjunctions/prepositions of ≤3 letters; capitalize both parts of hyphenated major words
 *   and the first word after a colon, em dash or end punctuation.
 * - Chicago 17/18: lowercase articles, and/but/for/or/nor, all prepositions regardless of length,
 *   "to" and "as"; always capitalize the first and last word of the title and subtitle.
 * - MLA 9: like Chicago, plus "so" and "yet" lowercased.
 */
export function toTitleCase(s: string, rules: TitleCaseRules = "chicago"): string {
  if (!s) return s;
  const toks = tokenize(s);
  const shouting = isShouting(s);
  const keep = shouting || isAllLower(letters(s)) ? normalizeCaseless(toks, shouting) : new Set<Tok>();
  const minor = minorSet(rules);
  for (const info of wordInfos(toks)) {
    const t = info.tok;
    if (t.nocase || keep.has(t) || isUrlish(t.core)) continue;
    const parts = t.core.split("-");
    t.core = parts
      .map((p, i) => {
        if (!p || isProtected(p)) return p;
        const lower = p.toLowerCase();
        const plain = isAllLower(p) || isCapitalized(p);
        if (!plain) return p;
        const forceCap = i === 0 && (info.start || parts.length > 1 || (info.last && rules !== "apa"));
        if (forceCap) return capitalize(p);
        if (i > 0) {
          if (i === parts.length - 1 && info.last && rules !== "apa") return capitalize(p);
          if (rules === "chicago" && CHICAGO_PREFIXES.has(parts[i - 1].toLowerCase()) && isAllLower(p)) return lower;
          if (minor.has(lower) || (rules === "chicago" && CHICAGO_PREFIXES.has(parts[i - 1].toLowerCase()) && isCommonWord(p))) return lower;
          return capitalize(p);
        }
        if (minor.has(lower) && !(info.last && rules !== "apa")) return lower;
        return capitalize(p);
      })
      .join("-");
  }
  return render(toks);
}

// ---------------------------------------------------------------------------
// Sentence case
// ---------------------------------------------------------------------------

function cleanLower(w: string): string {
  return w.toLowerCase().replace(/['’]s?$/, "");
}

/** Indices of words that belong to proper names and must keep their capitals. */
function properNameMask(words: WordInfo[]): boolean[] {
  const n = words.length;
  const mask = new Array<boolean>(n).fill(false);
  const cores = words.map((w) => w.tok.core);
  const caps = cores.map((c) => isCapitalized(c) || isAcronym(c));
  const lc = cores.map(cleanLower);
  const proper = cores.map((c, i) => caps[i] && (isAcronym(c) || !isCommonWord(c)));

  // Known phrases ("United States").
  for (let i = 0; i < n; i++) {
    const raw0 = cores[i].toLowerCase();
    const candidates = PHRASES_BY_FIRST.get(raw0) ?? [];
    const alt = lc[i] !== raw0 ? PHRASES_BY_FIRST.get(lc[i]) : undefined;
    for (const ph of alt ? [...candidates, ...alt] : candidates) {
      if (i + ph.length > n) continue;
      let ok = true;
      for (let k = 0; k < ph.length && ok; k++) {
        const raw = cores[i + k].toLowerCase();
        if (raw !== ph[k] && lc[i + k] !== ph[k]) ok = false;
        else if (!caps[i + k]) ok = false;
      }
      if (ok) for (let k = 0; k < ph.length; k++) mask[i + k] = true;
    }
  }
  // "South Asian", "Northern Ireland", "St. Louis".
  for (let i = 0; i + 1 < n; i++) {
    if (caps[i] && PLACE_MODIFIERS.has(lc[i].replace(/\.$/, "")) && proper[i + 1]) mask[i] = true;
  }
  // "Harvard University", "Mississippi River", "University of Michigan", "Institute of Technology".
  for (let i = 0; i < n; i++) {
    if (!caps[i] || !INSTITUTION_NOUNS.has(lc[i])) continue;
    const prevProper = i > 0 && (proper[i - 1] || mask[i - 1]) && caps[i - 1];
    let j = i + 1;
    let chain: number[] = [];
    let ofSeen = false;
    while (j < n && CHAIN_CONNECTORS.has(lc[j]) && !caps[j]) { if (lc[j] === "of") ofSeen = true; j++; }
    if (ofSeen) {
      while (j < n && caps[j] && !words[j].start) {
        chain.push(j);
        if (proper[j]) break;
        j++;
        while (j < n && CHAIN_CONNECTORS.has(lc[j]) && !caps[j]) j++;
      }
      if (!prevProper && !chain.some((k) => proper[k] || mask[k])) chain = [];
    }
    if (prevProper || chain.length) {
      mask[i] = true;
      for (const k of chain) mask[k] = true;
    }
  }
  return mask;
}

/**
 * Convert to sentence case (APA/Vancouver reference titles): capitalize the first word and the
 * first word after a colon, question mark, exclamation mark, em dash or full stop; keep proper
 * nouns, acronyms and deliberately mixed-case words.
 */
export function toSentenceCase(s: string): string {
  if (!s) return s;
  const toks = tokenize(s);
  const shouting = isShouting(s);
  const caseless = shouting || isAllLower(letters(s));
  const keep = caseless ? normalizeCaseless(toks, shouting) : new Set<Tok>();
  const words = wordInfos(toks);
  const mask = caseless ? new Array<boolean>(words.length).fill(false) : properNameMask(words);
  words.forEach((info, wi) => {
    const t = info.tok;
    if (t.nocase || isUrlish(t.core)) return;
    if (keep.has(t)) {
      if (info.start) t.core = capitalize(t.core);
      return;
    }
    t.core = t.core
      .split("-")
      .map((p, i) => {
        if (!p) return p;
        if (i === 0 && info.start) return isProtected(p) ? p : capitalize(p);
        if (isProtected(p)) return p;
        if (caseless) return p; // already normalised; proper nouns restored
        if (isCapitalized(p)) {
          if (mask[wi] && i === 0) return p;
          if (mask[wi] && !isCommonWord(p)) return p;
          if (mask[wi] && t.core.split("-").length === 1) return p;
          return isCommonWord(p) ? p.toLowerCase() : p;
        }
        return p;
      })
      .join("-");
  });
  return render(toks);
}

/** Convert an ALL-CAPS title to title case (or return it unchanged if it isn't shouting). */
export function fixShouting(s: string, rules: TitleCaseRules = "chicago"): string {
  if (!s || !isShouting(s)) return s;
  return toTitleCase(s, rules);
}
