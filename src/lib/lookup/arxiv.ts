/** arXiv lookup via the arXiv Atom API. */
import type { CslItem } from "../types";
import { parseNames } from "../text/names";
import { apiText } from "./fetch";
import type { Found } from "./doi";
import { decodeEntities } from "./html";
import { isoDate, tidyTitle } from "./util";

/** Extract a bare arXiv id (new "2101.01234v2" or old "hep-th/9901001") from input. */
export function parseArxivId(input: string): string | undefined {
  const s = input.trim().replace(/^arxiv\s*:\s*/i, "");
  const url = s.match(/arxiv\.org\/(?:abs|pdf|html)\/([^?#\s]+?)(?:\.pdf)?(?:[?#]|$)/i);
  const cand = url ? url[1] : s.replace(/^10\.48550\/arxiv\./i, "");
  const m = cand.match(/^(\d{4}\.\d{4,5}(?:v\d+)?)$/i) ?? cand.match(/^([a-z][a-z.-]+\/\d{7}(?:v\d+)?)$/i);
  return m ? m[1] : undefined;
}

function tag(xml: string, name: string): string | undefined {
  const m = xml.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : undefined;
}

function tags(xml: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(m[1]);
  return out;
}

export function parseArxivAtom(xml: string, requestedId: string): { item: Partial<CslItem>; warnings: string[] } | null {
  const entry = tags(xml, "entry")[0];
  if (!entry) return null;
  const idUrl = tag(entry, "id") ?? "";
  if (!/arxiv\.org\/abs\//.test(idUrl)) return null; // error entries have a different id
  const title = tidyTitle(tag(entry, "title"), { keepPeriod: true });
  if (!title || /^error$/i.test(title)) return null;
  const fullId = idUrl.replace(/^.*arxiv\.org\/abs\//, "");
  const baseId = fullId.replace(/v\d+$/, "");
  const version = /v\d+$/.test(requestedId) ? requestedId.match(/v(\d+)$/)![1] : fullId.match(/v(\d+)$/)?.[1];
  const authors = tags(entry, "author").map((a) => tag(a, "name") ?? "").filter(Boolean);
  const warnings: string[] = [];
  const journalDoi = tag(entry, "arxiv:doi");
  const journalRef = tag(entry, "arxiv:journal_ref");
  if (journalDoi) warnings.push(`This preprint has a published version (DOI ${journalDoi}${journalRef ? `, ${journalRef}` : ""}); consider citing that instead.`);
  else if (journalRef) warnings.push(`This preprint was published as: ${journalRef}.`);
  const item: Partial<CslItem> = {
    type: "article",
    genre: "Preprint",
    title,
    author: parseNames(authors),
    issued: isoDate(tag(entry, "published")),
    publisher: "arXiv",
    number: `arXiv:${baseId}`,
    DOI: `10.48550/arXiv.${baseId}`,
    URL: `https://arxiv.org/abs/${baseId}${/v\d+$/.test(requestedId) ? `v${version}` : ""}`,
    abstract: tag(entry, "summary"),
  };
  if (/v\d+$/.test(requestedId) && version) item.version = version;
  return { item, warnings };
}

export async function lookupArxiv(input: string, opts: { timeoutMs?: number } = {}): Promise<Found | null> {
  const id = parseArxivId(input);
  if (!id) return null;
  const r = await apiText(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}&max_results=1`, {
    timeoutMs: opts.timeoutMs ?? 6000,
    headers: { Accept: "application/atom+xml" },
  });
  if (!r.ok || !r.data) return null;
  const parsed = parseArxivAtom(r.data, id);
  return parsed ? { item: parsed.item, provider: "arXiv", warnings: parsed.warnings } : null;
}
