/** Small helpers for the main page that don't need React. */
import { findDuplicate } from "@/lib/text/dedupe";
import { formatName } from "@/lib/text/names";
import type { CslItem, IdentifierKind, LookupResponse } from "@/lib/types";

export const KIND_LABEL: Record<IdentifierKind, string> = {
  doi: "DOI", isbn: "ISBN", pmid: "PubMed ID", pmcid: "PubMed Central ID", arxiv: "arXiv ID",
  url: "Link", issn: "ISSN", search: "Search",
};

export function year(item: CslItem): string {
  const y = item.issued?.["date-parts"]?.[0]?.[0];
  return y ? String(y) : "";
}

export function authorsLine(item: CslItem): string {
  const names = (item.author ?? item.editor ?? []).map((n) => formatName(n)).filter(Boolean);
  if (names.length > 3) return `${names.slice(0, 3).join(", ")} et al.`;
  return names.join(", ");
}

export async function lookup(q: string): Promise<LookupResponse> {
  try {
    const r = await fetch(`/api/lookup?q=${encodeURIComponent(q)}`);
    return (await r.json()) as LookupResponse;
  } catch {
    return { kind: "search", items: [], error: "Couldn't reach the lookup service. Check your connection and try again." };
  }
}

export function download(data: Blob | string, filename: string, mime: string) {
  const blob = typeof data === "string" ? new Blob([data], { type: mime }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A project name made safe for a download's file name. */
export function safeName(s: string) {
  return s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "bibliography";
}

/** The candidates that duplicate neither an existing item nor an earlier candidate. */
export function newItems(candidates: CslItem[], existing: CslItem[]): CslItem[] {
  const pool = existing.slice();
  const fresh: CslItem[] = [];
  for (const it of candidates) {
    if (findDuplicate(it, pool)) continue;
    fresh.push(it);
    pool.push(it);
  }
  return fresh;
}
