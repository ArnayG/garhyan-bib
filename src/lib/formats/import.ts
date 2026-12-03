/**
 * importText: auto-detect and parse CSL-JSON, BibTeX/BibLaTeX, RIS, PubMed MEDLINE (.nbib),
 * EndNote XML, or a plain list of identifiers (returned for the UI to look up).
 */
import type { CslItem } from "../types";

export type ImportFormat = "csl-json" | "bibtex" | "ris" | "nbib" | "endnote-xml" | "identifiers" | "unknown";

export type ImportResult = {
  items: CslItem[];
  format: ImportFormat | string;
  errors: string[];
  /** DOIs/ISBNs/URLs/PMIDs/arXiv IDs to look up (nothing is fetched here). */
  identifiers: string[];
};

export function detectFormat(text: string): ImportFormat {
  const s = text.replace(/^﻿/, "").trim();
  if (!s) return "unknown";
  if (/^[[{]/.test(s)) {
    try { JSON.parse(s); return "csl-json"; } catch { /* maybe BibTeX starting with { ? no */ }
    if (/^\[/.test(s) || /^\{\s*"/.test(s)) return "csl-json";
  }
  if (/^<\?xml|^<xml>|^<records>/i.test(s) && /<record>/.test(s)) return "endnote-xml";
  if (/^\s*@[A-Za-z]+\s*[{(]/m.test(s)) return "bibtex";
  if (/^TY\s{1,2}-/m.test(s)) return "ris";
  if (/^PMID\s*-\s*\d+/m.test(s) || (/^TI\s{2}- /m.test(s) && /^(AU|FAU)\s*- /m.test(s))) return "nbib";
  return "identifiers";
}

export async function importText(text: string): Promise<ImportResult> {
  const format = detectFormat(text);
  const result: ImportResult = { items: [], format, errors: [], identifiers: [] };
  try {
    switch (format) {
      case "csl-json": {
        const { parseCslJson } = await import("./csljson");
        Object.assign(result, parseCslJson(text.replace(/^﻿/, "")));
        break;
      }
      case "bibtex": {
        const { parseBibtex } = await import("./bibtex");
        Object.assign(result, parseBibtex(text));
        break;
      }
      case "ris": {
        const { parseRis } = await import("./ris");
        Object.assign(result, parseRis(text));
        break;
      }
      case "nbib": {
        const { parseNbib } = await import("./nbib");
        Object.assign(result, parseNbib(text));
        break;
      }
      case "endnote-xml": {
        const { parseEndnoteXml } = await import("./endnote");
        Object.assign(result, parseEndnoteXml(text));
        break;
      }
      case "identifiers": {
        const { extractIdentifierList } = await import("./identifiers");
        const list = extractIdentifierList(text);
        if (list) {
          result.identifiers = list.identifiers;
          for (const line of list.unrecognized.slice(0, 20)) result.errors.push(`Not a DOI, ISBN, PMID, arXiv ID or URL: "${line.slice(0, 80)}"`);
          if (list.unrecognized.length > 20) result.errors.push(`…and ${list.unrecognized.length - 20} more unrecognised lines`);
        } else {
          result.format = "unknown";
          result.errors.push("Couldn't recognise this format. Paste BibTeX, RIS, CSL-JSON, PubMed (.nbib), EndNote XML, or one DOI/ISBN/URL per line.");
        }
        break;
      }
      default:
        result.errors.push("Nothing to import.");
    }
  } catch (e) {
    result.errors.push(`Import failed: ${(e as Error).message}`);
  }
  // Guarantee unique ids even if a cleaner reused one.
  const seen = new Set<string>();
  const { newId } = await import("./normalize");
  for (const it of result.items) {
    if (!it.id || seen.has(it.id)) it.id = newId();
    seen.add(it.id);
  }
  return result;
}
