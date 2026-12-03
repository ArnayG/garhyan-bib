/** Recognise a pasted list of DOIs / ISBNs / PMIDs / PMCIDs / arXiv IDs / URLs (one per line). */
import { detectIdentifier, normalizeDoi, validIsbn } from "../text/identifiers";

export type ListedIdentifier = { kind: "doi" | "isbn" | "pmid" | "pmcid" | "arxiv" | "url"; value: string };

/** Classify one token; undefined when it isn't an identifier. */
export function classifyIdentifier(raw: string): ListedIdentifier | undefined {
  const s = raw.trim().replace(/^[<(\["']+|[>)\]"',;]+$/g, "").trim();
  if (!s) return undefined;
  if (/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}\/\S+$/i.test(s)) {
    const d = normalizeDoi(s);
    if (d) return { kind: "doi", value: d };
  }
  const arx = s.match(/^(?:arxiv:\s*|https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\/)?(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)(?:\.pdf)?$/i);
  if (arx && (/^arxiv/i.test(s) || /arxiv\.org/i.test(s) || /^\d{4}\.\d{4,5}(v\d+)?$/.test(s))) return { kind: "arxiv", value: arx[1] };
  const pmc = s.match(/^(?:pmcid:\s*)?(PMC\d{4,9})$/i);
  if (pmc) return { kind: "pmcid", value: pmc[1].toUpperCase() };
  const pmid = s.match(/^(?:pmid:?\s*)(\d{1,9})$/i) ?? s.match(/^https?:\/\/(?:www\.)?(?:pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov\/pubmed)\/(\d{1,9})\/?$/i);
  if (pmid) return { kind: "pmid", value: pmid[1] };
  const isbnish = s.replace(/^isbn(?:-1[03])?:?\s*/i, "");
  if (/^[\d\s-]{9,17}[\dXx]$/.test(isbnish) && validIsbn(isbnish.replace(/[\s-]/g, ""))) return { kind: "isbn", value: isbnish.replace(/[\s-]/g, "").toUpperCase() };
  if (/^\d{7,8}$/.test(s)) return { kind: "pmid", value: s };
  if (/^https?:\/\/\S+\.\S+$/i.test(s) || /^www\.\S+\.\S+$/i.test(s)) {
    const d = normalizeDoi(s);
    if (d && /doi\.org\//i.test(s)) return { kind: "doi", value: d };
    return { kind: "url", value: /^www\./i.test(s) ? `https://${s}` : s };
  }
  try {
    const det = detectIdentifier(s);
    if (det.kind !== "search" && det.kind !== "issn") return { kind: det.kind, value: det.value };
  } catch { /* stub or bad input */ }
  return undefined;
}

/**
 * If (nearly) every non-empty line is one or more identifiers, return them (original
 * text, trimmed, de-duplicated) plus the lines that weren't recognised.
 */
export function extractIdentifierList(text: string): { identifiers: string[]; unrecognized: string[] } | undefined {
  const lines = text.split(/\r\n?|\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return undefined;
  const ids: string[] = [];
  const bad: string[] = [];
  for (const line of lines) {
    const cleaned = line.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, "");
    if (classifyIdentifier(cleaned)) { ids.push(cleaned.replace(/[,;]+$/, "")); continue; }
    const tokens = cleaned.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length > 1 && tokens.every((t) => classifyIdentifier(t))) { ids.push(...tokens); continue; }
    // "Title ... https://doi.org/10.x" lines: pick the identifier out of the line
    const doi = cleaned.match(/\b10\.\d{4,9}\/[^\s"<>]+/);
    if (doi && cleaned.length < 400 && tokens.length > 1) { ids.push(doi[0].replace(/[.,;)\]]+$/, "")); continue; }
    bad.push(line);
  }
  if (!ids.length || ids.length < bad.length) return undefined;
  const seen = new Set<string>();
  const unique = ids.filter((x) => { const k = x.toLowerCase(); return seen.has(k) ? false : (seen.add(k), true); });
  return { identifiers: unique, unrecognized: bad };
}
