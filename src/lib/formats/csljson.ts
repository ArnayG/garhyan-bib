/** CSL-JSON reader (citeproc-js, Zotero, Mendeley, Better BibTeX, Crossref-ish exports). */
import type { CslItem } from "../types";
import { normalizeItem } from "./normalize";

function looksLikeItem(o: unknown): o is Record<string, unknown> {
  if (!o || typeof o !== "object" || Array.isArray(o)) return false;
  const r = o as Record<string, unknown>;
  return typeof r.type === "string" || typeof r.title === "string" || Array.isArray(r.author) || typeof r.DOI === "string";
}

/** Unwrap common containers: arrays, {items:[…]}, {data:{…}}, id-keyed maps, Crossref {message}. */
export function extractCslObjects(json: unknown): unknown[] {
  if (Array.isArray(json)) return json.flatMap((x) => (looksLikeItem(x) ? [x] : extractCslObjects(x)));
  if (!json || typeof json !== "object") return [];
  const o = json as Record<string, unknown>;
  if (looksLikeItem(o) && !Array.isArray(o.items)) return [o];
  for (const k of ["items", "references", "data", "message", "csl", "bibliography"]) {
    if (o[k] && typeof o[k] === "object") {
      const inner = extractCslObjects(o[k]);
      if (inner.length) return inner;
    }
  }
  const vals = Object.values(o);
  if (vals.length && vals.every(looksLikeItem)) return vals;
  return [];
}

export function parseCslJson(text: string): { items: CslItem[]; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { items: [], errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  const objs = extractCslObjects(json);
  const items: CslItem[] = [];
  const errors: string[] = [];
  if (!objs.length) errors.push("The JSON doesn't contain any CSL-JSON items.");
  objs.forEach((o, i) => {
    try {
      const raw = { ...(o as Record<string, unknown>) };
      // Crossref message shape: title/container-title are arrays
      for (const k of ["title", "container-title", "short-container-title", "subtitle"]) {
        if (Array.isArray(raw[k])) raw[k] = (raw[k] as unknown[])[0];
      }
      if (raw["short-container-title"] && !raw["container-title-short"]) raw["container-title-short"] = raw["short-container-title"];
      delete raw["short-container-title"];
      if (typeof raw.subtitle === "string" && typeof raw.title === "string" && raw.subtitle) raw.title = `${raw.title}: ${raw.subtitle}`;
      delete raw.subtitle;
      if (raw.issued === undefined && raw["published-print"]) raw.issued = raw["published-print"];
      if (raw.issued === undefined && raw["published-online"]) raw.issued = raw["published-online"];
      for (const k of ["published-print", "published-online", "published", "created", "deposited", "indexed", "reference", "link", "license", "relation", "content-domain"]) delete raw[k];
      // Zotero: "note" may carry "Citation Key: x" / "tex.key: x"
      if (typeof raw.note === "string" && !raw["citation-key"]) {
        const m = raw.note.match(/^(?:Citation Key|tex\.(?:key|ids)):\s*(\S+)\s*$/im);
        if (m) {
          raw["citation-key"] = m[1];
          raw.note = raw.note.replace(m[0], "").trim();
        }
      }
      const item = normalizeItem(raw);
      if (!item.title && !item.author && !item.DOI && !item.URL) { errors.push(`CSL-JSON item ${i + 1} has no title, author or identifier`); return; }
      items.push(item);
    } catch (e) {
      errors.push(`CSL-JSON item ${i + 1}: ${(e as Error).message}`);
    }
  });
  return { items, errors };
}
