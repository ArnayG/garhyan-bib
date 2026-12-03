/**
 * Finds a DOI, arXiv id, ISBN or title in a PDF, entirely in the browser (the
 * file never leaves the device). Reads uncompressed parts (XMP metadata, the
 * document info dictionary) and inflates Flate streams to scan the first pages'
 * text.
 */
import { latin1 } from "./bytes";
import { normalizeDoi } from "./text/identifiers";

type PdfFindings = { doi?: string; arxiv?: string; isbn?: string; title?: string; pages?: number };

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"<>(){}[\]]+[^\s"<>(){}[\].,;:'])/i;
// arXiv's own margin stamp: "arXiv:1706.03762v7  [cs.CL]  2 Aug 2023". Bare "arXiv:..." in the
// text is usually a cited paper, so only the stamp form counts.
const ARXIV_STAMP_RE = /arXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)\s+\[[a-z-]+(?:\.[A-Za-z-]+)?\]/;
/** Only the first pages count for a DOI; later ones are usually in the references. */
const FIRST_PAGES = 3;
const ISBN_RE = /\bISBN(?:-1[03])?:?\s*((?:97[89][-\s]?)?\d{1,5}[-\s]?\d{1,7}[-\s]?\d{1,7}[-\s]?[\dX])\b/i;


/** Inflates a Flate stream, keeping whatever came out before any error (trailing bytes, truncation). */
async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  try {
    const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
  } catch {
    /* keep partial output */
  }
  if (!chunks.length) return null;
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** Text drawn by Tj/TJ/' operators in a content stream (literal strings only). */
export function contentText(stream: string): string {
  const parts: string[] = [];
  const unescape = (x: string) =>
    x.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c: string) => ({ n: "\n", r: "\r", t: "\t", b: "", f: "" } as Record<string, string>)[c] ?? (/^[0-7]+$/.test(c) ? String.fromCharCode(parseInt(c, 8)) : c));
  const re = /\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(?:Tj|'|")|(T\*|Td|TD|ET)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stream))) {
    if (m[1] !== undefined) {
      // Big negative kerning inside TJ usually means a space.
      for (const t of m[1].matchAll(/\(((?:[^()\\]|\\.)*)\)|(-?\d+(?:\.\d+)?)/g)) {
        if (t[1] !== undefined) parts.push(unescape(t[1]));
        else if (Number(t[2]) < -200) parts.push(" ");
      }
    } else if (m[2] !== undefined) parts.push(unescape(m[2]));
    else parts.push(" ");
  }
  return parts.join("").replace(/\s+/g, " ");
}

function decodePdfString(raw: string): string {
  // UTF-16BE with BOM, as used in /Title.
  if (raw.startsWith("þÿ")) {
    let s = "";
    for (let i = 2; i + 1 < raw.length; i += 2) s += String.fromCharCode((raw.charCodeAt(i) << 8) | raw.charCodeAt(i + 1));
    return s;
  }
  return raw;
}

/** A (literal string) with its backslash escapes dropped, decoded. */
const literalString = (s: string) => decodePdfString(s.replace(/\\(.)/g, "$1"));
/** A <hex string> as char codes. */
const hexString = (h: string) => h.replace(/\s/g, "").replace(/../g, (x) => String.fromCharCode(parseInt(x, 16)));

function cleanDoi(d: string): string | undefined {
  try {
    return normalizeDoi(d.replace(/[.,;)\]]+$/, "")) ?? undefined;
  } catch {
    return undefined;
  }
}

function plausibleTitle(t: string | undefined): string | undefined {
  if (!t) return undefined;
  const s = t.replace(/\s+/g, " ").trim();
  if (s.length < 8 || s.length > 300) return undefined;
  if (/^(untitled|microsoft word|document\d*|\S+\.(docx?|pdf|tex|dvi))/i.test(s)) return undefined;
  if (!/[a-z]{3}/i.test(s)) return undefined;
  return s;
}

export async function readPdf(file: Blob, opts: { maxStreams?: number } = {}): Promise<PdfFindings> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const raw = latin1(bytes);
  if (!raw.startsWith("%PDF")) throw new Error("That file isn't a PDF.");
  const out: PdfFindings = {};
  out.pages = (raw.match(/\/Type\s*\/Page[^s]/g) ?? []).length || undefined;

  // 1. Uncompressed metadata.
  const xmpDoi = raw.match(/<prism:doi>\s*([^<\s]+)\s*<\/prism:doi>/i)?.[1] ?? raw.match(/<dc:identifier>\s*(?:doi:)?\s*(10\.[^<\s]+)\s*<\/dc:identifier>/i)?.[1];
  if (xmpDoi) out.doi = cleanDoi(xmpDoi);
  const xmpTitle = raw.match(/<dc:title>\s*<rdf:Alt>\s*<rdf:li[^>]*>([^<]+)<\/rdf:li>/i)?.[1];
  const infoLiteral = raw.match(/\/Title\s*\(((?:[^()\\]|\\.)*)\)/)?.[1];
  const infoHex = infoLiteral === undefined ? raw.match(/\/Title\s*<([0-9A-Fa-f\s]{8,})>/)?.[1] : undefined;
  const infoTitle = infoLiteral ?? (infoHex === undefined ? undefined : hexString(infoHex));
  out.title = plausibleTitle(xmpTitle ? xmpTitle.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : infoTitle ? literalString(infoTitle) : undefined);
  if (!out.doi) {
    const d = raw.match(/\/DOI\s*\(([^)]+)\)/)?.[1] ?? raw.match(/doi\.org\/(10\.\d{4,9}\/[^\s)>"]+)/i)?.[1];
    if (d) out.doi = cleanDoi(d);
  }
  if (out.doi) return out;

  // 2. Text of the first pages, from Flate-compressed streams.
  let text = "";
  let pagesSeen = 0;
  const max = opts.maxStreams ?? 400;
  const streamRe = /<<((?:(?!>>)[\s\S]){0,800}?)>>\s*stream\r?\n/g;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = streamRe.exec(raw)) && n < max) {
    const dict = m[1];
    if (/\/Subtype\s*\/Image|\/Type\s*\/XObject|\/Length1|\/FontFile/.test(dict)) continue;
    const start = m.index + m[0].length;
    let end = raw.indexOf("endstream", start);
    if (end < 0) break;
    // Use the declared length when it's a plain number; otherwise drop the line break before "endstream".
    const len = Number(dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1]);
    if (len > 0 && start + len <= end) end = start + len;
    else while (end > start && (raw[end - 1] === "\n" || raw[end - 1] === "\r")) end--;
    n++;
    const chunk = bytes.subarray(start, end);
    let body: string;
    if (/\/FlateDecode/.test(dict)) {
      const inflated = await inflate(chunk);
      if (!inflated) continue;
      body = latin1(inflated);
    } else if (!/\/Filter/.test(dict)) body = latin1(chunk);
    else continue;
    if (/\/Type\s*\/ObjStm/.test(dict)) {
      // Compressed objects: the document info (title) and sometimes a /DOI entry live here.
      const d = body.match(/\/DOI\s*\(([^)]+)\)/)?.[1];
      if (d) out.doi = cleanDoi(d);
      const t = body.match(/\/Title\s*\(((?:[^()\\]|\\.)*)\)/)?.[1];
      if (t && !out.title) out.title = plausibleTitle(literalString(t));
      const tHex = !t ? body.match(/\/Title\s*<([0-9A-Fa-f\s]+)>/)?.[1] : undefined;
      if (tHex && !out.title) out.title = plausibleTitle(decodePdfString(hexString(tHex)));
      if (out.doi) break;
      continue;
    }
    if (/<x:xmpmeta|<rdf:RDF/.test(body)) {
      const d = body.match(/<prism:doi>\s*([^<\s]+)/i)?.[1];
      if (d) out.doi = cleanDoi(d);
      const t = body.match(/<dc:title>\s*<rdf:Alt>\s*<rdf:li[^>]*>([^<]+)/i)?.[1];
      if (t && !out.title) out.title = plausibleTitle(t);
      continue;
    }
    if (!/\bBT\b/.test(body)) continue;
    const pageText = contentText(body);
    const stamp = pageText.match(ARXIV_STAMP_RE)?.[1];
    if (stamp && !out.arxiv) out.arxiv = stamp;
    // Small streams are stamps and headers; only big ones count as pages of text.
    if (pagesSeen >= FIRST_PAGES) {
      if (body.length < 2000) continue;
      if (out.arxiv) break;
      continue;
    }
    if (body.length >= 2000) pagesSeen++;
    // Earlier text had no DOI, so only the new text and a little before it (a "doi.org/" cut off by the
    // stream boundary) need searching. Starting at a space keeps \b matching as in the full text.
    const from = Math.max(0, text.lastIndexOf(" ", text.length - 64));
    text += " " + pageText;
    const fresh = text.slice(from);
    const d = fresh.match(/doi\.org\/\s*(10\.\d{4,9}\/\S+)/i)?.[1] ?? fresh.match(/\bdoi:?\s*(10\.\d{4,9}\/\S+)/i)?.[1] ?? fresh.match(DOI_RE)?.[1];
    if (d) {
      out.doi = cleanDoi(d);
      break;
    }
  }
  if (!out.doi && !out.arxiv) {
    const i = text.match(ISBN_RE)?.[1];
    if (i) out.isbn = i.replace(/[-\s]/g, "");
  }
  return out;
}
