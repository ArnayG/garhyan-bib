/**
 * BibTeX / BibLaTeX reader and writer.
 *
 * The reader is a tolerant hand-written parser (one malformed entry produces an
 * error and parsing resumes at the next "@"), with @string macros, # concatenation,
 * month macros, crossref inheritance, LaTeX accent decoding and BibLaTeX fields
 * (date, journaltitle, location, urldate, eprint…).
 */
import type { CslItem, CslName, CslType } from "../types";
import { latexToUnicode, unicodeToLatex } from "./latex";
import { monthNumber, normalizeItem, parseDateString } from "./normalize";

export type BibEntry = { type: string; key: string; fields: Record<string, string>; line: number };

const MONTH_MACROS: Record<string, string> = {
  jan: "January", feb: "February", mar: "March", apr: "April", may: "May", jun: "June",
  jul: "July", aug: "August", sep: "September", oct: "October", nov: "November", dec: "December",
};

class BibSyntaxError extends Error {}

/** Low-level: split BibTeX text into raw entries (values still LaTeX, braces kept). */
export function parseBibEntries(text: string): { entries: BibEntry[]; errors: string[] } {
  const s = text.replace(/^﻿/, "");
  const macros: Record<string, string> = { ...MONTH_MACROS };
  const entries: BibEntry[] = [];
  const errors: string[] = [];
  let pos = 0;
  const newlines: number[] = [];
  for (let i = s.indexOf("\n"); i >= 0; i = s.indexOf("\n", i + 1)) newlines.push(i);
  const lineAt = (p: number) => {
    let lo = 0, hi = newlines.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (newlines[mid] < p) lo = mid + 1; else hi = mid; }
    return lo + 1;
  };

  const ws = () => {
    while (pos < s.length) {
      if (/\s/.test(s[pos])) pos++;
      else if (s[pos] === "%") { while (pos < s.length && s[pos] !== "\n") pos++; }
      else break;
    }
  };
  const ident = () => {
    const m = /^[^\s"#%'(),={}]+/.exec(s.slice(pos, pos + 500));
    if (!m) throw new BibSyntaxError(`expected a name at line ${lineAt(pos)}`);
    pos += m[0].length;
    return m[0];
  };
  const braced = (close: string): string => {
    // s[pos] is the opening delimiter
    const open = s[pos];
    pos++;
    const start = pos;
    let depth = 0;
    while (pos < s.length) {
      const ch = s[pos];
      if (ch === "\\") { pos += 2; continue; }
      if (ch === "{") depth++;
      else if (ch === "}") {
        if (depth === 0 && close === "}") { pos++; return s.slice(start, pos - 1); }
        depth--;
        if (depth < 0) throw new BibSyntaxError(`unbalanced "}" at line ${lineAt(pos)}`);
      } else if (ch === close && depth === 0) { pos++; return s.slice(start, pos - 1); }
      else if (ch === "@" && depth === 0 && open === '"' && /\n\s*$/.test(s.slice(start, pos))) {
        throw new BibSyntaxError(`unterminated quoted value starting at line ${lineAt(start)}`);
      }
      pos++;
    }
    throw new BibSyntaxError(`unterminated value starting at line ${lineAt(start)}`);
  };
  const value = (closer: string): string => {
    let out = "";
    for (;;) {
      ws();
      const ch = s[pos];
      if (ch === "{") out += "{" + braced("}") + "}"; // keep outer braces only for inner protection; stripped later
      else if (ch === '"') out += "{" + braced('"') + "}";
      else if (/\d/.test(ch ?? "")) { const m = /^\d+/.exec(s.slice(pos, pos + 64))!; out += m[0]; pos += m[0].length; }
      else if (ch && !"#,}" .includes(ch) && ch !== closer) {
        const name = ident().toLowerCase();
        if (name in macros) out += "{" + macros[name] + "}";
        else out += name; // undefined macro: keep the bare word
      } else throw new BibSyntaxError(`expected a value at line ${lineAt(pos)}`);
      ws();
      if (s[pos] === "#") { pos++; continue; }
      return out;
    }
  };

  while (pos < s.length) {
    const at = s.indexOf("@", pos);
    if (at < 0) break;
    pos = at + 1;
    // Anything outside an entry is a comment in BibTeX; ignore stray "@" (emails, prose).
    if (!/^[ \t]*[A-Za-z][\w-]*[ \t\r\n]*[{(]/.test(s.slice(pos, pos + 80))) continue;
    const startLine = lineAt(at);
    let type = "";
    try {
      ws();
      type = ident().toLowerCase();
      ws();
      const openCh = s[pos];
      if (openCh !== "{" && openCh !== "(") throw new BibSyntaxError(`expected "{" after @${type} at line ${startLine}`);
      const closer = openCh === "{" ? "}" : ")";
      if (type === "comment") {
        braced(closer);
        continue;
      }
      if (type === "preamble") {
        pos++; value(closer); ws(); if (s[pos] === closer) pos++;
        continue;
      }
      pos++;
      ws();
      if (type === "string") {
        const name = ident().toLowerCase();
        ws();
        if (s[pos] !== "=") throw new BibSyntaxError(`expected "=" in @string at line ${startLine}`);
        pos++;
        macros[name] = stripOuterBraces(value(closer));
        ws();
        if (s[pos] === closer) pos++;
        continue;
      }
      // entry key (may be empty)
      let key = "";
      const km = /^[^,\s}]*/.exec(s.slice(pos, pos + 500));
      key = km ? km[0] : "";
      pos += key.length;
      ws();
      const fields: Record<string, string> = {};
      if (s[pos] === ",") pos++;
      for (;;) {
        ws();
        if (s[pos] === closer) { pos++; break; }
        if (pos >= s.length) throw new BibSyntaxError(`entry "${key}" is not closed`);
        if (s[pos] === "@") throw new BibSyntaxError(`entry "${key}" is not closed (next entry starts at line ${lineAt(pos)})`);
        const fname = ident().toLowerCase();
        ws();
        if (s[pos] !== "=") throw new BibSyntaxError(`expected "=" after field "${fname}" in "${key}" at line ${lineAt(pos)}`);
        pos++;
        const v = value(closer);
        if (!(fname in fields)) fields[fname] = v;
        ws();
        if (s[pos] === ",") { pos++; continue; }
        ws();
        if (s[pos] === closer) { pos++; break; }
        throw new BibSyntaxError(`expected "," or end of entry after field "${fname}" in "${key}" at line ${lineAt(pos)}`);
      }
      entries.push({ type, key, fields, line: startLine });
    } catch (e) {
      if (!(e instanceof BibSyntaxError)) throw e;
      errors.push(`BibTeX entry at line ${startLine}${type ? ` (@${type})` : ""}: ${e.message}`);
      // resume at the next "@" that starts a line
      const re = /\n\s*@/g;
      re.lastIndex = at + 1;
      const next = re.exec(s);
      pos = next ? next.index + 1 : s.length;
    }
  }
  return { entries, errors };
}

function stripOuterBraces(v: string): string {
  // value() wraps every literal piece in {...}; join pieces
  let out = "";
  let i = 0;
  while (i < v.length) {
    if (v[i] === "{") {
      let depth = 0;
      const start = i;
      for (; i < v.length; i++) {
        if (v[i] === "\\") { i++; continue; }
        if (v[i] === "{") depth++;
        else if (v[i] === "}") { depth--; if (depth === 0) break; }
      }
      out += v.slice(start + 1, i);
      i++;
    } else { out += v[i]; i++; }
  }
  return out;
}

// ---------------------------------------------------------------------------
// BibTeX names

/** Split on top-level " and ". */
function splitTopLevel(s: string, sep: RegExp): string[] {
  const out: string[] = [];
  let depth = 0, last = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\") { i++; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (depth === 0) {
      sep.lastIndex = i;
      const m = sep.exec(s);
      if (m && m.index === i) { out.push(s.slice(last, i)); i += m[0].length - 1; last = i + 1; }
    }
  }
  out.push(s.slice(last));
  return out;
}

function firstLetterIsLower(word: string): boolean {
  // BibTeX rule: first alphabetic char at brace depth 0 decides; {\"u}ber-style special chars count by their letter.
  let depth = 0;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (ch === "{") {
      if (word[i + 1] === "\\" && depth === 0) {
        const dec = latexToUnicode(word.slice(i), { markup: false });
        const l = dec.match(/\p{L}/u);
        return l ? l[0] === l[0].toLowerCase() && l[0] !== l[0].toUpperCase() : false;
      }
      depth++;
      continue;
    }
    if (ch === "}") { depth--; continue; }
    if (depth > 0) continue;
    if (/\p{L}/u.test(ch)) return ch === ch.toLowerCase() && ch !== ch.toUpperCase();
  }
  return false;
}

export function parseBibtexName(raw: string): CslName | null {
  const s = raw.trim().replace(/\s+/g, " ");
  if (!s) return null;
  if (s.toLowerCase() === "others") return null;
  // Fully braced → literal (organization)
  if (/^\{.*\}$/.test(s) && splitTopLevel(s.slice(1, -1), /\}/y).length === 1 && balanced(s.slice(1, -1))) {
    return { literal: dec(s.slice(1, -1)) };
  }
  const parts = splitTopLevel(s, /,/y).map((p) => p.trim());
  let first: string[] = [], von: string[] = [], last: string[] = [], jr = "";
  const words = (p: string) => splitTopLevel(p, / /y).filter(Boolean);
  if (parts.length === 1) {
    const w = words(parts[0]);
    if (w.length === 1) {
      const n = dec(w[0]);
      return /^\{.*\}$/.test(w[0]) ? { literal: n } : { family: n };
    }
    // First von Last
    let i = 0;
    while (i < w.length - 1 && !firstLetterIsLower(w[i])) i++;
    first = w.slice(0, i);
    if (i === w.length - 1) { last = [w[i]]; }
    else {
      let j = w.length - 2;
      while (j > i && !firstLetterIsLower(w[j])) j--;
      von = w.slice(i, j + 1);
      last = w.slice(j + 1);
    }
  } else {
    const vl = words(parts[0]);
    if (parts.length >= 3) { jr = parts[1]; first = words(parts.slice(2).join(", ")); }
    else first = words(parts[1]);
    let j = vl.length - 2;
    while (j >= 0 && !firstLetterIsLower(vl[j])) j--;
    // von = leading lowercase words
    let k = 0;
    while (k < vl.length - 1 && firstLetterIsLower(vl[k])) k++;
    von = vl.slice(0, k);
    last = vl.slice(k);
  }
  const name: CslName = {};
  const family = dec(last.join(" "));
  if (family) name.family = family;
  const given = dec(first.join(" "));
  if (given) name.given = given;
  const particle = dec(von.join(" "));
  if (particle) name["non-dropping-particle"] = particle;
  if (jr) name.suffix = dec(jr);
  if (!name.family && name.given) return { literal: name.given };
  return name;
}

function balanced(s: string): boolean {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (s[i] === "{") d++;
    else if (s[i] === "}") { d--; if (d < 0) return false; }
  }
  return d === 0;
}

const dec = (s: string) => latexToUnicode(s, { markup: false });

export function parseBibtexNames(raw: string): CslName[] {
  return splitTopLevel(raw.replace(/\s+/g, " "), /\s+and\s+/iy).map(parseBibtexName).filter((n): n is CslName => !!n);
}

// ---------------------------------------------------------------------------
// Entry → CSL

const TYPE_MAP: Record<string, CslType> = {
  article: "article-journal", book: "book", mvbook: "book", inbook: "chapter", bookinbook: "chapter",
  suppbook: "chapter", incollection: "chapter", suppcollection: "chapter", booklet: "pamphlet",
  collection: "book", mvcollection: "book", reference: "book", mvreference: "book", inreference: "entry-encyclopedia",
  proceedings: "book", mvproceedings: "book", inproceedings: "paper-conference", conference: "paper-conference",
  manual: "book", mastersthesis: "thesis", phdthesis: "thesis", thesis: "thesis", techreport: "report",
  report: "report", misc: "document", online: "webpage", electronic: "webpage", www: "webpage",
  webpage: "webpage", patent: "patent", periodical: "periodical", suppperiodical: "article-journal",
  dataset: "dataset", data: "dataset", software: "software", unpublished: "manuscript", standard: "standard",
  video: "motion_picture", movie: "motion_picture", audio: "song", music: "song", artwork: "graphic",
  image: "graphic", letter: "personal_communication", legislation: "legislation", legal: "legislation",
  jurisdiction: "legal_case", review: "review", performance: "performance", map: "map", preprint: "article",
  presentation: "speech", talk: "speech", unpublishedtalk: "speech",
};

const IN_TYPES = new Set(["inbook", "incollection", "inproceedings", "bookinbook", "suppbook", "suppcollection", "inreference", "conference"]);

function resolveCrossrefs(entries: BibEntry[]): void {
  const byKey = new Map(entries.map((e) => [e.key.toLowerCase(), e]));
  for (const e of entries) {
    const ref = e.fields.crossref ?? e.fields.xdata;
    if (!ref) continue;
    const parent = byKey.get(stripOuterBraces(ref).trim().toLowerCase());
    if (!parent || parent === e) continue;
    for (const [k, v] of Object.entries(parent.fields)) {
      if (k === "crossref" || k === "xdata" || k === "ids" || k === "key") continue;
      if (k === "title" && IN_TYPES.has(e.type)) { if (!e.fields.booktitle) e.fields.booktitle = v; continue; }
      if (k === "subtitle" && IN_TYPES.has(e.type)) { if (!e.fields.booksubtitle) e.fields.booksubtitle = v; continue; }
      if (k === "author" && IN_TYPES.has(e.type) && e.type !== "inbook") { if (!e.fields.bookauthor && e.fields.author) e.fields.bookauthor = v; else if (!e.fields.author) e.fields.author = v; continue; }
      if (k === "shorttitle" || k === "abstract" || k === "keywords" || k === "note" || k === "pages") continue;
      if (!(k in e.fields)) e.fields[k] = v;
    }
  }
}

function joinTitle(title?: string, sub?: string): string | undefined {
  if (!title) return sub || undefined;
  if (!sub) return title;
  return /[:?!.]$/.test(title) ? `${title} ${sub}` : `${title}: ${sub}`;
}

/** Convert a parsed BibTeX entry into a raw CSL object (before normalizeItem). */
export function bibEntryToCsl(e: BibEntry): Record<string, unknown> {
  const raw: Record<string, string> = {};
  for (const [k, v] of Object.entries(e.fields)) raw[k] = stripOuterBraces(v);
  const f = (k: string) => (raw[k] !== undefined && raw[k].trim() !== "" ? latexToUnicode(raw[k]) : undefined);
  const plain = (k: string) => (raw[k] !== undefined && raw[k].trim() !== "" ? latexToUnicode(raw[k], { markup: false }) : undefined);
  const verbatim = (k: string) => (raw[k] !== undefined && raw[k].trim() !== "" ? raw[k].trim().replace(/\\([_&%#$~])/g, "$1").replace(/^\\url\{(.*)\}$/, "$1") : undefined);

  let type: CslType = TYPE_MAP[e.type] ?? "document";
  const out: Record<string, unknown> = { type };
  if (e.key) out["citation-key"] = e.key;

  // names
  for (const [bib, csl] of [
    ["author", "author"], ["editor", "editor"], ["translator", "translator"], ["bookauthor", "container-author"],
    ["editora", "editor"], ["director", "director"], ["composer", "composer"], ["commentator", "contributor"],
  ] as const) {
    if (raw[bib] && !out[csl]) out[csl] = parseBibtexNames(raw[bib]);
  }

  out.title = joinTitle(f("title"), f("subtitle"));
  if (f("titleaddon") && out.title) out.title = `${out.title}. ${f("titleaddon")}`;
  out["title-short"] = f("shorttitle");

  const journal = f("journaltitle") ?? f("journal");
  const book = joinTitle(f("booktitle"), f("booksubtitle")) ?? (IN_TYPES.has(e.type) ? f("maintitle") : undefined);
  out["container-title"] = journal ?? book;
  if (journal && f("journalsubtitle")) out["container-title"] = joinTitle(journal, f("journalsubtitle"));
  out["container-title-short"] = f("shortjournal") ?? f("journalabbr") ?? f("journal-abbreviation");
  if (!IN_TYPES.has(e.type) && f("maintitle") && !out["container-title"]) out["collection-title"] = f("maintitle");
  if (f("series")) out["collection-title"] = f("series");
  out["event-title"] = f("eventtitle");
  out["event-place"] = plain("venue");
  if (raw.eventdate) out["event-date"] = parseDateString(plain("eventdate"));

  out.volume = plain("volume");
  const number = plain("number");
  const issue = plain("issue");
  if (type === "article-journal" || type === "periodical" || e.type === "suppperiodical") {
    out.issue = issue ?? number;
    if (issue && number) out.number = number;
  } else if ((type === "book" || type === "chapter" || type === "paper-conference") && number && out["collection-title"]) {
    out["collection-number"] = number;
  } else {
    out.number = number;
    if (issue) out.issue = issue;
  }
  const pages = plain("pages");
  if (pages) out.page = pages.replace(/\s*[–—-]+\s*/g, "-");
  out["number-of-pages"] = plain("pagetotal");
  out["chapter-number"] = plain("chapter");
  out.edition = plain("edition");
  out.version = plain("version");
  out.publisher = plain("publisher") ?? plain("school") ?? plain("institution") ?? (e.type === "manual" || e.type === "misc" ? undefined : plain("organization"));
  if (!out.publisher && plain("organization")) out.publisher = plain("organization");
  out["publisher-place"] = plain("location") ?? plain("address");

  // dates
  const date = plain("date");
  if (date) out.issued = parseDateString(date);
  else if (raw.year) {
    const yearStr = plain("year") ?? "";
    const y = yearStr.match(/-?\d{4}/);
    if (y) {
      const parts: number[] = [+y[0]];
      const mo = raw.month ? monthNumber(plain("month")) : undefined;
      if (mo && mo <= 12) {
        parts.push(mo);
        const d = parseInt(plain("day") ?? "", 10);
        if (d >= 1 && d <= 31) parts.push(d);
      }
      out.issued = { "date-parts": [parts], ...(mo && mo > 12 ? { season: mo - 20 } : {}) };
      if (/^\d{4}\s*[-–/]+\s*\d{4}$/.test(yearStr)) out.issued = parseDateString(yearStr.replace(/\s*[-–]+\s*/, "/"));
    } else out.issued = { literal: yearStr };
  }
  const urldate = plain("urldate") ?? plain("accessed") ?? plain("lastchecked");
  if (urldate) out.accessed = parseDateString(urldate);
  if (raw.origdate) out["original-date"] = parseDateString(plain("origdate"));

  // identifiers & links
  out.DOI = verbatim("doi");
  let url = verbatim("url");
  const howpublished = raw.howpublished ? raw.howpublished.trim() : undefined;
  if (howpublished) {
    const m = howpublished.match(/\\url\{([^}]*)\}/) ?? howpublished.match(/^(https?:\/\/\S+)$/);
    if (m) url = url ?? m[1].replace(/\\([_&%#$~])/g, "$1");
    else out.medium = f("howpublished");
  }
  out.URL = url;
  out.ISBN = plain("isbn");
  out.ISSN = plain("issn");
  out.PMID = plain("pmid");
  out.PMCID = plain("pmcid");
  const eprinttype = (plain("eprinttype") ?? plain("archiveprefix") ?? plain("archiveprefix"))?.toLowerCase();
  const eprint = plain("eprint");
  if (eprint) {
    if (eprinttype === "arxiv" || /^\d{4}\.\d{4,5}(v\d+)?$/.test(eprint) || /^[a-z-]+(\.[A-Z]{2})?\/\d{7}$/.test(eprint)) {
      if (!journal && (type === "document" || type === "article" || type === "article-journal" || type === "report" || type === "webpage")) {
        type = "article";
        out.publisher = out.publisher ?? "arXiv";
        out.number = out.number ?? `arXiv:${eprint}`;
      }
      if (!out.URL) out.URL = `https://arxiv.org/abs/${eprint}`;
      if (!out.DOI && /^\d{4}\.\d{4,5}/.test(eprint)) out.DOI = `10.48550/arXiv.${eprint.replace(/v\d+$/, "")}`;
    } else if (eprinttype === "pubmed" && !out.PMID) out.PMID = eprint;
    else if (eprinttype === "pmc" && !out.PMCID) out.PMCID = eprint;
    else if (eprinttype === "doi" && !out.DOI) out.DOI = eprint;
  }

  // genre / thesis / misc
  const genre = plain("type");
  if (e.type === "phdthesis") out.genre = genre ?? "Doctoral dissertation";
  else if (e.type === "mastersthesis") out.genre = genre ?? "Master's thesis";
  else if (genre) {
    const g = genre.toLowerCase();
    out.genre = g === "phdthesis" ? "Doctoral dissertation" : g === "mathesis" || g === "mastersthesis" ? "Master's thesis" : g === "techreport" ? "Technical report" : genre;
  }
  const subtype = plain("entrysubtype")?.toLowerCase();
  if (type === "article-journal" && subtype === "newspaper") type = "article-newspaper";
  else if (type === "article-journal" && subtype === "magazine") type = "article-magazine";
  if (type === "document") {
    if (url && !book && !out.publisher && !out.volume && !out.page) type = "webpage";
    else if (journal) type = "article-journal";
  }
  if (type === "webpage") {
    const site = out["container-title"] ?? f("organization") ?? (out.medium as string | undefined);
    if (site) out["container-title"] = site;
    if (site && site === out.medium) delete out.medium;
    if (site && out.publisher === f("organization")) delete out.publisher;
  }
  out.type = type;

  out.abstract = plain("abstract");
  const kw = plain("keywords") ?? plain("keyword");
  if (kw) out.keyword = kw.split(/\s*[,;]\s*/).filter(Boolean).join(", ");
  out.language = plain("langid") ?? plain("language");
  const note = [plain("note"), plain("addendum")].filter(Boolean).join(". ");
  if (note) out.note = note;
  out.annote = plain("annote") ?? plain("annotation");
  out.archive = plain("archive");
  out.archive_location = plain("archive_location") ?? plain("library");
  out.medium = out.medium ?? plain("medium");
  out.status = plain("pubstate");
  return out;
}

export function parseBibtex(text: string): { items: CslItem[]; errors: string[] } {
  const { entries, errors } = parseBibEntries(text);
  resolveCrossrefs(entries);
  const items: CslItem[] = [];
  // Entries referenced only as crossref parents with no title of their own are still exported; keep all.
  for (const e of entries) {
    try {
      const csl = bibEntryToCsl(e);
      if (!csl.title && !csl.author && !csl["container-title"] && !csl.DOI && !csl.URL) {
        errors.push(`BibTeX entry "${e.key}" (line ${e.line}) has no usable fields`);
        continue;
      }
      items.push(normalizeItem(csl));
    } catch (err) {
      errors.push(`BibTeX entry "${e.key}" (line ${e.line}): ${(err as Error).message}`);
    }
  }
  return { items, errors };
}

// ---------------------------------------------------------------------------
// Writer

export type BibExportMode = "bibtex" | "biblatex";

const STOPWORDS = new Set([
  "a", "an", "the", "on", "of", "in", "and", "for", "to", "at", "by", "from", "with", "as", "is", "are",
  "der", "die", "das", "le", "la", "les", "el", "los", "un", "une", "ein", "eine", "de", "il", "lo",
]);

function asciiFold(s: string): string {
  return s
    .replace(/ß/g, "ss").replace(/[æÆ]/g, "ae").replace(/[œŒ]/g, "oe").replace(/[øØ]/g, "o").replace(/[łŁ]/g, "l")
    .replace(/[đĐðÐ]/g, "d").replace(/[þÞ]/g, "th")
    .normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, "");
}

function baseKey(item: CslItem): string {
  const names = item.author ?? item.editor ?? item["container-author"] ?? item.director ?? item.composer;
  const n = names?.[0];
  let who = "";
  if (n) {
    who = n.family ?? n.literal ?? n.given ?? "";
    if (n.literal && !n.family) who = who.split(/\s+/).find((w) => !STOPWORDS.has(w.toLowerCase())) ?? who;
  }
  if (!who) who = item.publisher ?? item["container-title"] ?? "anon";
  const year = item.issued?.["date-parts"]?.[0]?.[0];
  const words = asciiFold(stripTags(item.title ?? "")).toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const word = words.find((w) => !STOPWORDS.has(w) && w.length > 1) ?? words[0] ?? "";
  const fold = (x: string) => asciiFold(x).toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${fold(who.split(/\s+/).pop() ?? who) || "anon"}${year ? String(year).replace(/[^0-9-]/g, "") : "nd"}${word}`;
}

/** Citation keys: existing citation-key if valid, else authorYYYYword; duplicates get a, b, c… */
export function citationKeys(items: CslItem[]): string[] {
  const valid = (k: unknown): k is string => typeof k === "string" && /^[^\s"#%'(),={}\\~]+$/.test(k);
  const taken = new Set<string>();
  return items.map((it) => {
    const base = valid(it["citation-key"]) ? (it["citation-key"] as string) : baseKey(it);
    let key = base;
    for (let i = 0; taken.has(key); i++) key = base + suffix(i);
    taken.add(key);
    return key;
  });
}
function suffix(i: number): string {
  let s = "";
  let n = Math.max(0, i);
  do { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
}

function encodeRich(s: string, unicode: boolean, protect: boolean): string {
  // Convert CSL rich text (<i>, <b>, <sup>, <sub>, small caps, nocase) to LaTeX.
  const out: string[] = [];
  const re = /<(\/?)(i|b|em|strong|sup|sub|span)(\s[^>]*)?>/gi;
  let last = 0;
  const stack: string[] = [];
  let m: RegExpExecArray | null;
  const text = (t: string) => {
    if (!protect) return unicodeToLatex(decodeEntities(t), { unicode });
    const r = protectWords(t, unicode);
    if (t.trim()) protectState.atStart = false;
    return r;
  };
  while ((m = re.exec(s))) {
    out.push(text(s.slice(last, m.index)));
    last = re.lastIndex;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const close = stack.pop();
      out.push(close ?? "");
    } else {
      const attrs = m[3] ?? "";
      if (tag === "i" || tag === "em") { out.push("\\textit{"); stack.push("}"); }
      else if (tag === "b" || tag === "strong") { out.push("\\textbf{"); stack.push("}"); }
      else if (tag === "sup") { out.push("\\textsuperscript{"); stack.push("}"); }
      else if (tag === "sub") { out.push("\\textsubscript{"); stack.push("}"); }
      else if (/small-caps/.test(attrs)) { out.push("\\textsc{"); stack.push("}"); }
      else if (/nocase/.test(attrs)) { out.push("{"); stack.push("}"); }
      else stack.push("");
    }
  }
  out.push(text(s.slice(last)));
  while (stack.length) out.push(stack.pop()!);
  return out.join("");
}

function decodeEntities(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " })[e as string] ?? _);
}

/** Is the title (mostly) in Title Case? Then capitalized words aren't evidence of proper nouns. */
function looksTitleCase(title: string): boolean {
  const words = stripTags(title).split(/\s+/).filter((w) => /^\p{L}/u.test(w) && w.length > 3);
  if (words.length < 2) return true;
  const caps = words.filter((w) => /^\p{Lu}/u.test(w)).length;
  return caps / words.length >= 0.75;
}

let titleIsTitleCase = true;

/** Protect acronyms, mixed-case words, and (in sentence-case titles) capitalized words after the first. */
function protectWords(t: string, unicode: boolean): string {
  const plainText = decodeEntities(t);
  return plainText.split(/(\s+)/).map((tok, idx, arr) => {
    if (/^\s+$/.test(tok) || !tok) return tok;
    const core = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const enc = unicodeToLatex(tok, { unicode });
    if (!core) return enc;
    const letters = core.replace(/[^\p{L}]/gu, "");
    const isFirst = arr.slice(0, idx).every((x) => /^\s*$/.test(x)) && protectState.atStart;
    const afterColon = idx >= 2 && /[:?!.]$/.test(arr[idx - 2]);
    const innerCaps = /^.+\p{Lu}/u.test(core) && letters.length > 1; // DNA, iPhone, McDonald, COVID-19
    const allCaps = letters.length >= 2 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
    const capitalized = /^\p{Lu}/u.test(core);
    let protect = innerCaps || allCaps || /^\p{Ll}+\p{Lu}/u.test(core);
    if (!protect && capitalized && !titleIsTitleCase && !isFirst && !afterColon) protect = true;
    if (core.length === 1 && core === "I") protect = false;
    if (!protect) return enc;
    // put braces around the word core only, keep punctuation outside
    const lead = tok.match(/^[^\p{L}\p{N}]*/u)![0];
    const trail = tok.match(/[^\p{L}\p{N}]*$/u)![0];
    const mid = tok.slice(lead.length, tok.length - trail.length);
    return unicodeToLatex(lead, { unicode }) + "{" + unicodeToLatex(mid, { unicode }) + "}" + unicodeToLatex(trail, { unicode });
  }).join("");
}
const protectState = { atStart: true };

function encodeTitle(title: string, unicode: boolean): string {
  titleIsTitleCase = looksTitleCase(title);
  protectState.atStart = true;
  return encodeRich(title, unicode, true);
}

function nameToBibtex(n: CslName, unicode: boolean): string {
  const e = (s: string) => unicodeToLatex(s, { unicode });
  if (n.literal || (!n.given && n.family && /\s/.test(n.family) && !n["non-dropping-particle"])) return `{${e(n.literal ?? n.family ?? "")}}`;
  const family = [n["non-dropping-particle"], n.family].filter(Boolean).join(" ");
  const fam = n.family && /\s/.test(n.family) ? `${n["non-dropping-particle"] ? e(n["non-dropping-particle"]) + " " : ""}{${e(n.family)}}` : e(family);
  const given = [n.given, n["dropping-particle"]].filter(Boolean).join(" ");
  if (n.suffix) return `${fam}, ${e(n.suffix)}, ${e(given)}`;
  return given ? `${fam}, ${e(given)}` : fam;
}

const BIBTEX_TYPES: Partial<Record<CslType, string>> = {
  "article-journal": "article", "article-magazine": "article", "article-newspaper": "article", review: "article",
  "review-book": "article", book: "book", classic: "book", collection: "book", chapter: "incollection",
  "entry-encyclopedia": "incollection", "entry-dictionary": "incollection", entry: "incollection",
  "paper-conference": "inproceedings", report: "techreport", manuscript: "unpublished", pamphlet: "booklet",
  periodical: "book",
};
const BIBLATEX_TYPES: Partial<Record<CslType, string>> = {
  "article-journal": "article", "article-magazine": "article", "article-newspaper": "article", review: "review",
  "review-book": "review", book: "book", classic: "book", collection: "collection", chapter: "incollection",
  "entry-encyclopedia": "inreference", "entry-dictionary": "inreference", entry: "inreference",
  "paper-conference": "inproceedings", report: "report", manuscript: "unpublished", pamphlet: "booklet",
  thesis: "thesis", webpage: "online", post: "online", "post-weblog": "online", patent: "patent",
  dataset: "dataset", software: "software", periodical: "periodical", standard: "standard",
  motion_picture: "video", broadcast: "video", song: "audio", graphic: "artwork", personal_communication: "letter",
  legislation: "legislation", bill: "legislation", legal_case: "jurisdiction", speech: "unpublished",
};
const MONTH_ABBR = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function isoDate(d: CslItem["issued"]): string | undefined {
  const parts = d?.["date-parts"];
  if (!parts?.length) return undefined;
  const one = (p: (number | string)[]) => p.map((x, i) => (i === 0 ? String(x).padStart(4, "0") : String(x).padStart(2, "0"))).join("-");
  const s = parts.length > 1 ? `${one(parts[0])}/${one(parts[1])}` : one(parts[0]);
  return d?.circa ? `${s}~` : s;
}

function bibEntryType(item: CslItem, mode: BibExportMode): string {
  const t = item.type;
  if (mode === "biblatex") {
    if (t === "article") return item["container-title"] ? "article" : item.URL || item.number ? "online" : "misc";
    return BIBLATEX_TYPES[t] ?? "misc";
  }
  if (t === "thesis") return /master|m\.?a\.?|m\.?sc|msc/i.test(item.genre ?? "") ? "mastersthesis" : "phdthesis";
  if (t === "article") return item["container-title"] ? "article" : "misc";
  if (t === "book" && item.editor && !item.author) return "book";
  return BIBTEX_TYPES[t] ?? "misc";
}

export function formatBibtex(items: CslItem[], mode: BibExportMode = "bibtex"): string {
  const unicode = mode === "biblatex";
  const keys = citationKeys(items);
  const blocks: string[] = [];
  items.forEach((item, idx) => {
    const fields: [string, string][] = [];
    const add = (k: string, v: string | number | undefined | null, enc: "text" | "raw" | "title" = "text") => {
      if (v === undefined || v === null || String(v).trim() === "") return;
      const s = String(v).trim();
      const val = enc === "raw" ? s.replace(/[{}]/g, (c) => `\\${c}`) : enc === "title" ? encodeTitle(s, unicode) : encodeRich(s, unicode, false);
      fields.push([k, `{${val}}`]);
    };
    const names = (k: string, list?: CslName[]) => {
      if (list?.length) fields.push([k, `{${list.map((n) => nameToBibtex(n, unicode)).join(" and ")}}`]);
    };
    const type = bibEntryType(item, mode);
    names("author", item.author ?? (item.type === "motion_picture" ? item.director : undefined));
    names("editor", item.editor);
    names("translator", item.translator);
    if (mode === "biblatex") names("bookauthor", item["container-author"]);
    add("title", item.title, "title");
    if (item.type === "article-newspaper") add("entrysubtype", "newspaper");
    else if (item.type === "article-magazine") add("entrysubtype", "magazine");
    if (mode === "biblatex" && item["title-short"]) add("shorttitle", item["title-short"], "title");
    const container = item["container-title"];
    if (type === "article" || (mode === "bibtex" && item.type === "article-journal")) add(mode === "biblatex" ? "journaltitle" : "journal", container);
    else if (type === "incollection" || type === "inproceedings" || type === "inreference" || type === "inbook") add("booktitle", container, "title");
    else if (container && mode === "biblatex" && type === "online") add("organization", container);
    else if (container && type === "misc" && mode === "bibtex") add("howpublished", container);
    else if (container) add(mode === "biblatex" ? "maintitle" : "booktitle", container, "title");
    if (mode === "biblatex") add("shortjournal", item["container-title-short"]);
    add("series", item["collection-title"], "title");
    add("eventtitle", mode === "biblatex" ? item["event-title"] : undefined);
    add("venue", mode === "biblatex" ? item["event-place"] : undefined);
    add("edition", item.edition);
    add("volume", item.volume);
    if (type === "article" || type === "periodical") {
      if (mode === "biblatex") { add("number", item.issue ?? item.number); }
      else add("number", item.issue ?? item.number);
    } else {
      add("number", item.number ?? item["collection-number"] ?? item.issue);
    }
    if (item.page) add("pages", String(item.page).replace(/\s*[–—-]+\s*/g, "--"), "raw");
    if (mode === "biblatex") add("pagetotal", item["number-of-pages"]);
    if (mode === "biblatex") add("chapter", item["chapter-number"] as string | undefined);
    const pub = item.publisher;
    if (type === "phdthesis" || type === "mastersthesis" || (mode === "biblatex" && type === "thesis")) add(mode === "biblatex" ? "institution" : "school", pub);
    else if (type === "techreport" || (mode === "biblatex" && type === "report")) add("institution", pub);
    else if (type !== "online") add("publisher", pub);
    else if (pub && !container) add("organization", pub);
    add(mode === "biblatex" ? "location" : "address", item["publisher-place"]);
    if (item.genre && (type === "techreport" || type === "report" || type === "thesis" || type === "phdthesis" || type === "mastersthesis" || type === "misc")) {
      const g = item.genre;
      if (!(type === "phdthesis" && /doctoral|ph\.?d/i.test(g)) && !(type === "mastersthesis" && /master/i.test(g))) add("type", g);
    }
    const issued = item.issued;
    if (mode === "biblatex") {
      const iso = isoDate(issued);
      if (iso) add("date", iso, "raw");
      else if (issued?.literal) add("year", issued.literal);
    } else {
      const p = issued?.["date-parts"]?.[0];
      if (p?.[0] !== undefined) {
        add("year", p[0]);
        const mo = p[1] !== undefined ? +p[1] : undefined;
        if (mo && mo >= 1 && mo <= 12) fields.push(["month", MONTH_ABBR[mo - 1]]);
        // BibTeX has no day field; keep the full date in `date` (ignored by BibTeX, read by biber/Zotero/JabRef)
        const iso = isoDate(issued);
        if (p.length > 2 || (issued?.["date-parts"]?.length ?? 0) > 1) add("date", iso, "raw");
      } else if (issued?.literal) add("year", issued.literal);
    }
    const acc = isoDate(item.accessed);
    if (acc) add("urldate", acc, "raw");
    if (item.DOI) add("doi", item.DOI, "raw");
    if (item.URL) {
      if (mode === "bibtex" && type === "misc") fields.push(["howpublished", `{\\url{${item.URL.replace(/[{}]/g, "")}}}`]);
      add("url", item.URL, "raw");
    }
    if (item.type === "article" && item.publisher === "arXiv" && typeof item.number === "string" && /^arXiv:/i.test(item.number)) {
      add("eprint", item.number.replace(/^arXiv:/i, ""), "raw");
      add(mode === "biblatex" ? "eprinttype" : "archiveprefix", "arXiv");
    }
    add("isbn", item.ISBN, "raw");
    add("issn", item.ISSN, "raw");
    if (item.PMID) add(mode === "biblatex" ? "eprint" : "pmid", item.PMID, "raw");
    if (item.PMID && mode === "biblatex" && !fields.some(([k]) => k === "eprinttype")) add("eprinttype", "pubmed");
    if (item.language) add(mode === "biblatex" ? "langid" : "language", item.language);
    if (item.keyword) add("keywords", item.keyword);
    if (item.abstract) add("abstract", item.abstract);
    if (item.note) add("note", item.note);
    // de-duplicate field names (first wins)
    const seen = new Set<string>();
    const unique = fields.filter(([k]) => (seen.has(k) ? false : (seen.add(k), true)));
    const width = Math.max(...unique.map(([k]) => k.length), 0);
    const body = unique.map(([k, v]) => `  ${k.padEnd(width)} = ${v}`).join(",\n");
    blocks.push(`@${type}{${keys[idx]}${body ? ",\n" + body : ""}\n}`);
  });
  return blocks.join("\n\n") + (blocks.length ? "\n" : "");
}
