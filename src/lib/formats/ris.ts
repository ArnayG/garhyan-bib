/** RIS reader/writer (Zotero, EndNote, Mendeley, PubMed, Scopus, Web of Science flavours). */
import type { CslItem, CslName, CslType } from "../types";
import { parseName } from "../text/names";
import { normalizeItem, parseDateString, splitParticle } from "./normalize";

const RIS_TO_CSL: Record<string, CslType> = {
  JOUR: "article-journal", JFULL: "article-journal", EJOUR: "article-journal", ABST: "article-journal",
  INPR: "article-journal", BOOK: "book", EBOOK: "book", EDBOOK: "book", WHOLE: "book", CTLG: "book",
  SER: "book", CLSWK: "classic", CHAP: "chapter", ECHAP: "chapter", ELEC: "webpage", WEB: "webpage",
  BLOG: "post-weblog", NEWS: "article-newspaper", MGZN: "article-magazine", THES: "thesis",
  RPRT: "report", GOVDOC: "report", CONF: "paper-conference", CPAPER: "paper-conference",
  VIDEO: "motion_picture", MPCT: "motion_picture", SOUND: "song", MUSIC: "musical_score", MAP: "map",
  PAT: "patent", COMP: "software", DATA: "dataset", DBASE: "dataset", AGGR: "dataset", GEN: "document",
  STAT: "legislation", LEGAL: "legislation", CASE: "legal_case", BILL: "bill", HEAR: "hearing",
  ICOMM: "personal_communication", PCOMM: "personal_communication", UNPB: "manuscript", UNPD: "manuscript",
  MANSCPT: "manuscript", ENCYC: "entry-encyclopedia", DICT: "entry-dictionary", ART: "graphic",
  FIGURE: "figure", CHART: "graphic", PAMP: "pamphlet", SLIDE: "speech", STAND: "standard",
  MULTI: "document", ADVS: "document", ANCIENT: "classic", EQUA: "document", EXPR: "document",
  INTV: "interview", PREPRINT: "article", SOFTWARE: "software",
};

const CSL_TO_RIS: Partial<Record<CslType, string>> = {
  "article-journal": "JOUR", article: "JOUR", book: "BOOK", classic: "CLSWK", collection: "EDBOOK",
  chapter: "CHAP", webpage: "ELEC", post: "ELEC", "post-weblog": "BLOG", "article-newspaper": "NEWS",
  "article-magazine": "MGZN", thesis: "THES", report: "RPRT", "paper-conference": "CPAPER",
  motion_picture: "VIDEO", broadcast: "VIDEO", song: "SOUND", musical_score: "MUSIC", map: "MAP",
  patent: "PAT", software: "COMP", dataset: "DATA", document: "GEN", legislation: "STAT",
  legal_case: "CASE", bill: "BILL", hearing: "HEAR", personal_communication: "PCOMM",
  manuscript: "UNPB", "entry-encyclopedia": "ENCYC", "entry-dictionary": "DICT", graphic: "ART",
  figure: "FIGURE", pamphlet: "PAMP", speech: "SLIDE", standard: "STAND", interview: "GEN",
  periodical: "JFULL", review: "JOUR", "review-book": "JOUR", regulation: "STAT", treaty: "STAT",
};

const BOOKISH = new Set<CslType>(["book", "classic", "collection", "chapter", "entry-encyclopedia", "entry-dictionary", "paper-conference"]);

type RisRecord = { tags: [string, string][]; line: number };

export function parseRisRecords(text: string): RisRecord[] {
  const lines = text.replace(/^﻿/, "").split(/\r\n?|\n/);
  const records: RisRecord[] = [];
  let cur: RisRecord | null = null;
  const tagRe = /^([A-Z][A-Z0-9])\s{1,2}-(?: (.*)|\s*)$/;
  lines.forEach((line, i) => {
    const m = tagRe.exec(line);
    if (m) {
      const tag = m[1];
      const val = (m[2] ?? "").trim();
      if (tag === "TY") { if (cur && cur.tags.length) records.push(cur); cur = { tags: [], line: i + 1 }; }
      if (!cur) cur = { tags: [], line: i + 1 };
      if (tag === "ER") { records.push(cur); cur = null; return; }
      cur.tags.push([tag, val]);
    } else if (cur && line.trim() && cur.tags.length) {
      // continuation line (long abstracts)
      const last = cur.tags[cur.tags.length - 1];
      last[1] = `${last[1]} ${line.trim()}`.trim();
    }
  });
  if (cur && (cur as RisRecord).tags.length) records.push(cur);
  return records;
}

function risName(v: string): CslName {
  const s = v.trim().replace(/\s+/g, " ");
  // RIS spec: "Last, First, Suffix"
  const parts = s.split(",").map((x) => x.trim());
  if (parts.length === 1) {
    return /\s/.test(s) ? parseName(s) : { literal: s };
  }
  const n: CslName = { family: parts[0] };
  if (parts[1]) n.given = parts[1];
  if (parts[2]) n.suffix = parts[2];
  return splitParticle(n);
}

export function risRecordToCsl(rec: RisRecord): Record<string, unknown> {
  const all = (t: string) => rec.tags.filter(([k, v]) => k === t && v).map(([, v]) => v);
  const one = (...ts: string[]) => { for (const t of ts) { const v = all(t)[0]; if (v) return v; } return undefined; };
  const ty = (one("TY") ?? "GEN").toUpperCase();
  const type: CslType = RIS_TO_CSL[ty] ?? "document";
  const out: Record<string, unknown> = { type };
  const names = (...ts: string[]) => ts.flatMap((t) => all(t)).flatMap((v) => v.split(/\s*;\s*/)).filter(Boolean).map(risName);

  const authors = names("AU", "A1");
  if (authors.length) out.author = authors;
  const eds = names("ED");
  // A2 is the secondary author: editor for chapters/conference papers, series editor for books
  const a2 = names("A2");
  if (eds.length) out.editor = eds;
  else if (a2.length && (type === "chapter" || type === "paper-conference" || type === "entry-encyclopedia")) out.editor = a2;
  else if (a2.length && type === "book") out["collection-editor"] = a2;
  const a3 = names("A3");
  if (a3.length) out[type === "motion_picture" ? "producer" : "collection-editor"] = a3;
  const a4 = names("A4");
  if (a4.length) out.translator = a4;

  let title = one("TI", "T1", "CT");
  const bt = one("BT");
  if (!title && bt && (type === "book" || type === "classic")) title = bt;
  out.title = title;
  out["title-short"] = one("ST");
  const t2 = one("T2");
  let container = t2 ?? one("JF", "JO", "JA", "J2", "J1");
  if (!container && bt && bt !== title) container = bt;
  if (type === "book" && t2 && !bt) { out["collection-title"] = t2; container = undefined; }
  out["container-title"] = container;
  const short = one("J2", "JA", "J1");
  if (short && short !== container) out["container-title-short"] = short;
  const t3 = one("T3");
  if (t3) out["collection-title"] = t3;

  // dates: DA is the full date (Zotero, EndNote), PY/Y1 the year (sometimes full date)
  const da = one("DA");
  const py = one("PY", "Y1");
  const dDa = da ? parseDateString(da) : undefined;
  const dPy = py ? parseDateString(py) : undefined;
  const len = (d?: ReturnType<typeof parseDateString>) => d?.["date-parts"]?.[0]?.length ?? 0;
  if (dDa && len(dDa) >= len(dPy) && len(dDa) > 0) out.issued = dDa;
  else if (dPy && len(dPy)) {
    out.issued = dPy;
    // EndNote: PY 2020, DA "Mar 3" (no year)
    if (len(dPy) === 1 && da && !len(dDa)) {
      const combined = parseDateString(`${da} ${dPy["date-parts"]![0][0]}`);
      if (len(combined) > 1) out.issued = combined;
    }
  } else if (dDa || dPy) out.issued = dDa ?? dPy;
  const y2 = one("Y2");
  if (y2) out.accessed = parseDateString(y2);

  out.volume = one("VL");
  out.issue = one("IS", "CP");
  const sp = one("SP");
  const ep = one("EP");
  if (sp && ep && ep !== sp) out.page = `${sp}-${ep}`;
  else if (sp) {
    if (/^\d+$/.test(sp) && ((BOOKISH.has(type) && type !== "chapter" && type !== "paper-conference" && type !== "entry-encyclopedia" && type !== "entry-dictionary") || type === "thesis" || type === "report")) out["number-of-pages"] = sp;
    else out.page = sp.replace(/\s*[–—]\s*/g, "-");
  }
  out["number-of-volumes"] = one("NV");
  out.edition = one("ET");
  out.publisher = one("PB", "I2");
  out["publisher-place"] = one("CY", "PP");
  const sn = all("SN").flatMap((v) => v.split(/\s*[;,]\s*|\s+/)).filter(Boolean);
  for (const v of sn) {
    const bare = v.replace(/\(.*?\)/g, "").replace(/[^0-9Xx-]/g, "");
    const digits = bare.replace(/-/g, "");
    if (/^\d{4}-?\d{3}[\dXx]$/.test(bare) && !BOOKISH.has(type)) { if (!out.ISSN) out.ISSN = bare.toUpperCase(); }
    else if (/^(\d{9}[\dXx]|\d{13})$/.test(digits)) { if (!out.ISBN) out.ISBN = bare.toUpperCase(); }
    else if (/^\d{4}-?\d{3}[\dXx]$/.test(bare) && !out.ISSN) out.ISSN = bare.toUpperCase();
  }
  let doi = one("DO");
  if (!doi) {
    const m3 = one("M3");
    if (m3 && /10\.\d{4,9}\//.test(m3)) doi = m3;
    else if (m3) out.genre = m3;
    const n1 = all("N1").join(" ");
    const m = !doi && n1.match(/\b(10\.\d{4,9}\/[^\s;,]+)/);
    if (m) doi = m[1];
  } else {
    const m3 = one("M3");
    if (m3 && !/10\.\d{4,9}\//.test(m3) && (type === "thesis" || type === "report" || type === "document")) out.genre = m3;
  }
  if (doi) out.DOI = doi.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "").replace(/[.;]$/, "");
  const urls = all("UR").flatMap((v) => v.split(/\s*;\s*|\s+/)).filter((u) => /^https?:\/\//i.test(u));
  const url = urls.find((u) => !/doi\.org\//i.test(u)) ?? urls[0];
  if (url) out.URL = url;
  out.abstract = one("AB", "N2");
  const notes = all("N1").filter((n) => !/^<p>|^\s*$/.test(n) || n.length < 2000);
  if (notes.length) out.note = notes.join("\n");
  const kws = all("KW").flatMap((v) => v.split(/\s*;\s*/)).filter(Boolean);
  if (kws.length) out.keyword = kws.join(", ");
  out.language = one("LA");
  out.number = one("M1", "AN")?.match(/^\d[\w./-]*$/) && (type === "report" || type === "patent" || type === "bill" || type === "legislation" || type === "standard") ? one("M1", "AN") : undefined;
  if (type === "thesis" && !out.genre && one("M1")) out.genre = one("M1");
  out.archive = one("DP", "DB");
  if (out.archive && type !== "dataset" && type !== "webpage") delete out.archive; // database provider is noise for most styles
  out.medium = type === "motion_picture" || type === "song" ? one("M3") : undefined;
  const c1 = one("C1");
  if (c1 && type === "paper-conference") out["event-place"] = c1;
  const id = one("ID");
  if (id && /^[A-Za-z][\w:.-]*$/.test(id)) out["citation-key"] = id;
  return out;
}

export function parseRis(text: string): { items: CslItem[]; errors: string[] } {
  const items: CslItem[] = [];
  const errors: string[] = [];
  for (const rec of parseRisRecords(text)) {
    try {
      const raw = risRecordToCsl(rec);
      if (!raw.title && !raw.author && !raw.DOI && !raw.URL && !raw["container-title"]) {
        errors.push(`RIS record at line ${rec.line} has no title, author or identifier`);
        continue;
      }
      items.push(normalizeItem(raw));
    } catch (e) {
      errors.push(`RIS record at line ${rec.line}: ${(e as Error).message}`);
    }
  }
  return { items, errors };
}

// ---------------------------------------------------------------------------

function nameToRis(n: CslName): string {
  if (n.literal) return n.literal;
  const family = [n["non-dropping-particle"], n.family].filter(Boolean).join(" ");
  const given = [n.given, n["dropping-particle"]].filter(Boolean).join(" ");
  return [family, given, n.suffix].filter(Boolean).join(", ");
}

function risDate(d: CslItem["issued"]): string | undefined {
  const p = d?.["date-parts"]?.[0];
  if (!p?.length) return undefined;
  const y = String(p[0]).padStart(4, "0");
  const m = p[1] !== undefined ? String(p[1]).padStart(2, "0") : "";
  const day = p[2] !== undefined ? String(p[2]).padStart(2, "0") : "";
  return `${y}/${m}/${day}/`;
}

const stripHtml = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

export function formatRis(items: CslItem[]): string {
  const out: string[] = [];
  for (const item of items) {
    const lines: string[] = [];
    const add = (tag: string, v: unknown) => {
      if (v === undefined || v === null) return;
      const s = stripHtml(String(v)).replace(/\r?\n+/g, " ").trim();
      if (s) lines.push(`${tag}  - ${s}`);
    };
    const type = item.type;
    add("TY", CSL_TO_RIS[type] ?? "GEN");
    for (const n of item.author ?? (type === "motion_picture" ? item.director ?? [] : [])) add("AU", nameToRis(n));
    for (const n of item.editor ?? []) add(type === "chapter" || type === "paper-conference" ? "A2" : "ED", nameToRis(n));
    for (const n of item["collection-editor"] ?? []) add("A3", nameToRis(n));
    for (const n of item.translator ?? []) add("A4", nameToRis(n));
    add("TI", item.title);
    add("ST", item["title-short"]);
    if (item["container-title"]) add("T2", item["container-title"]);
    if (item["container-title-short"]) add("J2", item["container-title-short"]);
    add("T3", item["collection-title"]);
    const year = item.issued?.["date-parts"]?.[0]?.[0];
    if (year !== undefined) add("PY", year);
    else if (item.issued?.literal) add("PY", item.issued.literal);
    add("DA", risDate(item.issued));
    add("Y2", risDate(item.accessed));
    add("VL", item.volume);
    add("IS", item.issue);
    if (item.page) {
      const [sp, ep] = String(item.page).split(/\s*[-–—]+\s*/);
      add("SP", sp);
      if (ep) add("EP", ep);
    } else if (item["number-of-pages"]) add("SP", item["number-of-pages"]);
    add("ET", item.edition);
    add("NV", item["number-of-volumes"]);
    add("PB", item.publisher);
    add("CY", item["publisher-place"]);
    add("SN", item.ISBN ?? item.ISSN);
    add("DO", item.DOI);
    add("UR", item.URL);
    add("M1", item.number);
    add("M3", item.genre ?? item.medium);
    add("LA", item.language);
    for (const kw of (item.keyword ?? "").split(/\s*[,;]\s*/).filter(Boolean)) add("KW", kw);
    add("AB", item.abstract);
    add("N1", item.note);
    add("AN", item.PMID);
    if (item["citation-key"]) add("ID", item["citation-key"]);
    lines.push("ER  - ");
    out.push(lines.join("\r\n"));
  }
  return out.join("\r\n\r\n") + (out.length ? "\r\n" : "");
}
