/** PubMed / PubMed Central lookup via the NCBI Literature Citation Exporter. */
import type { CslItem } from "../types";
import { toTitleCase } from "../text/casing";
import { apiJson } from "./fetch";
import { lookupDoi, type Found } from "./doi";
import { stripMarkup, tidyTitle, withTimeout } from "./util";

/** "Methods in molecular biology (Clifton, N.J.)" → "Methods in Molecular Biology". */
export function fixPubmedJournal(s: string | undefined): string | undefined {
  if (!s) return undefined;
  let t = stripMarkup(s).replace(/\s*\((?:[^()]*,[^()]*|London|Oxford|Online|Print|Baltimore|Basel|Chicago|New York[^()]*|Washington[^()]*)\)\s*$/i, "").trim();
  t = t.replace(/\.$/, "");
  // PubMed stores journal names in sentence case; journals are cited in title case.
  if (t && t === t.charAt(0) + t.slice(1).toLowerCase() && /\s/.test(t)) t = toTitleCase(t);
  else if (t && /\b(of|in|and)\b/.test(t) && /\s[a-z]{4,}/.test(t)) t = toTitleCase(t);
  return t || undefined;
}

/** Remove PubMed title artifacts: trailing period, [translated titles in brackets]. */
export function fixPubmedTitle(s: string | undefined): string | undefined {
  if (!s) return undefined;
  let t = stripMarkup(s).trim();
  const bracket = t.match(/^\[(.*)\]\.?$/);
  if (bracket) t = bracket[1];
  return tidyTitle(t);
}

type NcbiCsl = Partial<CslItem> & { status?: string; message?: string };

export function normalizePubmedCsl(r: NcbiCsl): Partial<CslItem> {
  const item: Partial<CslItem> = {};
  for (const k of ["type", "author", "editor", "issued", "volume", "issue", "page", "DOI", "PMID", "PMCID", "ISSN", "container-title-short", "language", "abstract", "number", "publisher"]) {
    if (r[k] != null) item[k] = r[k];
  }
  item.title = fixPubmedTitle(r.title);
  item["container-title"] = fixPubmedJournal(r["container-title"]);
  if (typeof item.page === "string") item.page = item.page.replace(/\s*[-–—]\s*/g, "-");
  if (item.DOI) item.DOI = String(item.DOI).toLowerCase();
  if (!item.type) item.type = "article-journal";
  // "publisher-place" from PubMed is the journal's country, not a citation place.
  if (item.PMID) item.URL = `https://pubmed.ncbi.nlm.nih.gov/${item.PMID}/`;
  if (item.PMCID && !String(item.PMCID).startsWith("PMC")) item.PMCID = `PMC${item.PMCID}`;
  return item;
}

export async function lookupPubmed(kind: "pmid" | "pmcid", input: string, opts: { timeoutMs?: number } = {}): Promise<Found | null> {
  const digits = input.replace(/^\s*(pmid|pmcid|pmc)\s*:?\s*/i, "").replace(/\D/g, "");
  if (!digits) return null;
  const db = kind === "pmcid" ? "pmc" : "pubmed";
  const r = await apiJson<NcbiCsl | NcbiCsl[]>(`https://api.ncbi.nlm.nih.gov/lit/ctxp/v1/${db}/?format=csl&id=${digits}`, { timeoutMs: opts.timeoutMs ?? 6000, headers: { Accept: "*/*" } });
  const rec = Array.isArray(r.data) ? r.data[0] : r.data;
  if (!r.ok || !rec || !rec.title) return null;
  const pm = normalizePubmedCsl(rec);
  if (kind === "pmcid" && !pm.PMCID) pm.PMCID = `PMC${digits}`;

  // Cross-check with the DOI record: Crossref has better casing, item types (chapters
  // in book series are "article-journal" in PubMed) and full page ranges.
  if (pm.DOI) {
    const doi = await withTimeout(lookupDoi(String(pm.DOI), { timeoutMs: 3500 }), 3500, null);
    if (doi?.item?.title) {
      const merged: Partial<CslItem> = { ...doi.item, PMID: pm.PMID, PMCID: pm.PMCID };
      if (!merged.author?.length && pm.author) merged.author = pm.author;
      if (!merged.issued && pm.issued) merged.issued = pm.issued;
      if (!merged["container-title-short"] && pm["container-title-short"] && merged.type === "article-journal") merged["container-title-short"] = pm["container-title-short"];
      return { item: merged, provider: `PubMed + ${doi.provider}`, warnings: doi.warnings };
    }
  }
  return { item: pm, provider: kind === "pmcid" ? "PubMed Central" : "PubMed" };
}
