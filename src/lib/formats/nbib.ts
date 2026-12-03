/** PubMed MEDLINE / .nbib reader. */
import type { CslItem, CslName, CslType } from "../types";
import { normalizeItem, parseDateString, splitParticle } from "./normalize";

type Rec = { tags: [string, string][]; line: number };

export function parseNbibRecords(text: string): Rec[] {
  const lines = text.replace(/^﻿/, "").split(/\r\n?|\n/);
  const recs: Rec[] = [];
  let cur: Rec | null = null;
  const re = /^([A-Z][A-Z0-9]{1,3})\s*- (.*)$/;
  lines.forEach((line, i) => {
    const m = re.exec(line);
    if (m) {
      if (m[1] === "PMID" || !cur) { if (cur && cur.tags.length) recs.push(cur); cur = { tags: [], line: i + 1 }; }
      cur.tags.push([m[1], m[2].trim()]);
    } else if (cur && /^\s{2,}\S/.test(line) && cur.tags.length) {
      const last = cur.tags[cur.tags.length - 1];
      last[1] = `${last[1]} ${line.trim()}`;
    }
  });
  if (cur && (cur as Rec).tags.length) recs.push(cur);
  return recs;
}

/** "123-9" → "123-129" (MEDLINE abbreviates end pages). */
export function expandPages(pg: string): string {
  return pg.replace(/\b(\d+)-(\d+)\b/g, (all, a: string, b: string) => {
    if (b.length < a.length) {
      const full = a.slice(0, a.length - b.length) + b;
      return +full >= +a ? `${a}-${full}` : all;
    }
    return all;
  });
}

const LANG: Record<string, string> = { eng: "en", fre: "fr", ger: "de", spa: "es", ita: "it", por: "pt", jpn: "ja", chi: "zh", rus: "ru", dut: "nl", pol: "pl", kor: "ko", swe: "sv", dan: "da", nor: "no", tur: "tr", heb: "he", ara: "ar", gre: "el", cze: "cs", hun: "hu", fin: "fi" };

function medlineName(fau: string | undefined, au: string | undefined): CslName {
  if (fau) {
    const [family, given] = fau.split(/,\s*/, 2);
    const n: CslName = { family: family.trim() };
    if (given?.trim()) n.given = given.trim();
    return splitParticle(n);
  }
  const m = (au ?? "").match(/^(.*\S)\s+([A-Z]{1,4})$/);
  if (m) return { family: m[1], given: m[2].split("").join(". ") + "." };
  return { literal: (au ?? "").trim() };
}

function recToCsl(rec: Rec): Record<string, unknown> {
  const all = (t: string) => rec.tags.filter(([k]) => k === t).map(([, v]) => v);
  const one = (t: string) => all(t)[0];
  const pts = all("PT").map((p) => p.toLowerCase());
  let type: CslType = "article-journal";
  if (one("BTI") && one("TI")) type = "chapter";
  else if (one("BTI")) type = "book";
  else if (pts.includes("preprint")) type = "article";
  else if (pts.includes("dataset")) type = "dataset";
  const out: Record<string, unknown> = { type };

  // authors: walk tags in order so FAU and AU pair up
  const authors: CslName[] = [];
  const editors: CslName[] = [];
  let pendingFau: string | undefined;
  for (const [k, v] of rec.tags) {
    if (k === "FAU") { if (pendingFau) authors.push(medlineName(pendingFau, undefined)); pendingFau = v; }
    else if (k === "AU") { authors.push(medlineName(pendingFau, v)); pendingFau = undefined; }
    else if (k === "CN") authors.push({ literal: v.replace(/\.$/, "") });
    else if (k === "FED") editors.push(medlineName(v, undefined));
  }
  if (pendingFau) authors.push(medlineName(pendingFau, undefined));
  if (authors.length) out.author = authors;
  if (editors.length) out.editor = editors;

  const title = one("TI") ?? one("BTI");
  out.title = title?.replace(/^\[(.*)\]\.?$/, "$1").replace(/\.$/, "");
  if (type === "chapter") out["container-title"] = one("BTI");
  else if (type !== "book") out["container-title"] = one("JT");
  if (type === "article-journal") out["container-title-short"] = one("TA");
  out.volume = one("VI");
  out.issue = one("IP");
  const pg = one("PG");
  if (pg) out.page = expandPages(pg);
  const dp = one("DP");
  if (dp) out.issued = parseDateString(dp);
  out.abstract = all("AB").join(" ") || undefined;
  out.PMID = one("PMID");
  const pmc = one("PMC");
  if (pmc) out.PMCID = pmc;
  for (const aid of [...all("AID"), ...all("LID")]) {
    const m = aid.match(/^(\S+)\s+\[doi\]/i);
    if (m && !out.DOI) out.DOI = m[1];
  }
  for (const is of all("IS")) {
    const m = is.match(/^([\dXx-]{8,17})\s*\((Electronic|Print|Linking)\)/i);
    if (!m) continue;
    const v = m[1].toUpperCase();
    if (/^\d{4}-\d{3}[\dX]$/.test(v)) { if (!out.ISSN || /Print/i.test(m[2])) out.ISSN = v; }
    else if (!out.ISBN) out.ISBN = v;
  }
  if (type === "book" || type === "chapter") {
    out.publisher = one("PB");
    out["publisher-place"] = one("PL");
    out.edition = one("EN");
  }
  const la = one("LA");
  if (la) out.language = LANG[la.toLowerCase()] ?? la;
  const kws = [...all("OT"), ...all("MH")];
  if (kws.length) out.keyword = kws.map((k) => k.replace(/^\*/, "")).join(", ");
  if (type === "article" && out.PMID) out.publisher = one("JT");
  out.URL = out.PMID && !out.DOI ? `https://pubmed.ncbi.nlm.nih.gov/${out.PMID}/` : undefined;
  return out;
}

export function parseNbib(text: string): { items: CslItem[]; errors: string[] } {
  const items: CslItem[] = [];
  const errors: string[] = [];
  for (const rec of parseNbibRecords(text)) {
    try {
      const raw = recToCsl(rec);
      if (!raw.title && !raw.PMID) { errors.push(`MEDLINE record at line ${rec.line} has no title or PMID`); continue; }
      items.push(normalizeItem(raw));
    } catch (e) {
      errors.push(`MEDLINE record at line ${rec.line}: ${(e as Error).message}`);
    }
  }
  return { items, errors };
}
