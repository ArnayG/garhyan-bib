/** Exports: data formats (BibTeX, BibLaTeX, RIS, CSL-JSON) and rendered bibliographies (docx, rtf, html, text). */
import type { CslItem } from "../types";
import { formatBibtex } from "./bibtex";
import { formatRis } from "./ris";

export type { RenderedBibliography } from "./rendered";
export { exportDocx, DOCX_MIME } from "./docx";
export { exportRtf } from "./rtf";
export { exportHtml, bibliographyClipboardHtml, bibliographyPlainText } from "./html";
export { downloadBlob } from "./download";
export { citationKeys } from "./bibtex";

export function exportBibtex(items: CslItem[]): string {
  return formatBibtex(items, "bibtex");
}

export function exportBiblatex(items: CslItem[]): string {
  return formatBibtex(items, "biblatex");
}

export function exportRis(items: CslItem[]): string {
  return formatRis(items);
}

/** Pretty CSL-JSON without internal fields (keys starting with "_"). Ids are kept so re-import can map them. */
export function exportCslJson(items: CslItem[]): string {
  const clean = items.map((it) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(it)) {
      if (k.startsWith("_") || v === undefined || v === null || v === "") continue;
      if (Array.isArray(v) && !v.length) continue;
      out[k] = v;
    }
    return out;
  });
  return JSON.stringify(clean, null, 2) + "\n";
}
