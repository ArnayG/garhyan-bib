/** EndNote XML reader (File > Export > XML). Regex-based so it runs anywhere (no DOMParser needed). */
import type { CslItem, CslType } from "../types";
import { parseName } from "../text/names";
import { normalizeItem, parseDateString, splitParticle } from "./normalize";

const REF_TYPES: Record<string, CslType> = {
  "journal article": "article-journal", "electronic article": "article-journal", book: "book",
  "edited book": "book", "electronic book": "book", "book section": "chapter", "electronic book section": "chapter",
  "web page": "webpage", thesis: "thesis", report: "report", "government document": "report",
  "conference proceedings": "paper-conference", "conference paper": "paper-conference",
  "newspaper article": "article-newspaper", "magazine article": "article-magazine", generic: "document",
  "film or broadcast": "motion_picture", "audiovisual material": "motion_picture", "computer program": "software",
  dataset: "dataset", patent: "patent", "case": "legal_case", statute: "legislation", bill: "bill",
  hearing: "hearing", "personal communication": "personal_communication", manuscript: "manuscript",
  "unpublished work": "manuscript", "encyclopedia": "entry-encyclopedia", dictionary: "entry-dictionary",
  map: "map", artwork: "graphic", figure: "figure", pamphlet: "pamphlet", standard: "standard",
  "online database": "dataset", "online multimedia": "motion_picture", blog: "post-weblog", interview: "interview",
};
const REF_NUMS: Record<string, CslType> = {
  "17": "article-journal", "6": "book", "28": "book", "5": "chapter", "12": "webpage", "32": "thesis",
  "27": "report", "10": "paper-conference", "47": "paper-conference", "23": "article-newspaper",
  "19": "article-magazine", "13": "document", "21": "motion_picture", "9": "software", "59": "dataset",
  "25": "patent", "7": "legal_case", "31": "legislation", "4": "bill", "14": "hearing",
  "26": "personal_communication", "36": "manuscript", "34": "manuscript", "53": "entry-encyclopedia",
  "52": "entry-dictionary", "20": "map", "2": "graphic", "46": "standard", "56": "post-weblog",
};

const decodeXml = (s: string) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function inner(xml: string, path: string[]): string[] {
  let scopes = [xml];
  for (const tag of path) {
    const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g");
    scopes = scopes.flatMap((s) => Array.from(s.matchAll(re), (m) => m[1]));
  }
  return scopes;
}
const text = (s: string) => decodeXml(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
const first = (xml: string, ...path: string[]) => { const v = inner(xml, path)[0]; return v === undefined ? undefined : text(v) || undefined; };

export function looksLikeEndnoteXml(s: string): boolean {
  return /<records>\s*<record>/.test(s) && /<ref-type/.test(s);
}

export function parseEndnoteXml(xml: string): { items: CslItem[]; errors: string[] } {
  const items: CslItem[] = [];
  const errors: string[] = [];
  inner(xml, ["record"]).forEach((rec, i) => {
    try {
      const rt = rec.match(/<ref-type(?:\s+name="([^"]*)")?[^>]*>(\d*)<\/ref-type>/);
      const type: CslType = (rt?.[1] && REF_TYPES[rt[1].toLowerCase()]) || (rt?.[2] && REF_NUMS[rt[2]]) || "document";
      const out: Record<string, unknown> = { type };
      const names = (group: string) => inner(rec, ["contributors", group, "author"]).map(text).filter(Boolean).map((n) => {
        if (/,/.test(n)) { const [family, ...rest] = n.split(","); return splitParticle({ family: family.trim(), given: rest.join(",").trim() || undefined }); }
        return /\s/.test(n) ? parseName(n) : { literal: n };
      });
      const au = names("authors");
      if (au.length) out.author = au;
      const sec = names("secondary-authors");
      if (sec.length) out.editor = sec;
      const ter = names("tertiary-authors");
      if (ter.length) out["collection-editor"] = ter;
      const sub = names("subsidiary-authors");
      if (sub.length) out.translator = sub;
      out.title = first(rec, "titles", "title");
      out["container-title"] = first(rec, "titles", "secondary-title") ?? first(rec, "periodical", "full-title");
      out["container-title-short"] = first(rec, "periodical", "abbr-1") ?? first(rec, "titles", "alt-title");
      out["collection-title"] = first(rec, "titles", "tertiary-title");
      out["title-short"] = first(rec, "titles", "short-title");
      const year = first(rec, "dates", "year");
      const date = first(rec, "dates", "pub-dates", "date");
      if (date && year && !/\d{4}/.test(date)) out.issued = parseDateString(`${date} ${year}`);
      else if (date && /\d{4}/.test(date)) out.issued = parseDateString(date);
      else if (year) out.issued = parseDateString(year);
      out.volume = first(rec, "volume");
      out.issue = first(rec, "number");
      out.page = first(rec, "pages");
      out.edition = first(rec, "edition");
      out.publisher = first(rec, "publisher");
      out["publisher-place"] = first(rec, "pub-location");
      const isbn = first(rec, "isbn");
      if (isbn) out[/^\d{4}-?\d{3}[\dXx]$/.test(isbn.trim()) ? "ISSN" : "ISBN"] = isbn.split(/[\s;]/)[0];
      const doi = first(rec, "electronic-resource-num");
      if (doi && /10\.\d{4,9}\//.test(doi)) out.DOI = doi.match(/10\.\d{4,9}\/\S+/)![0];
      const url = inner(rec, ["urls", "related-urls", "url"]).map(text)[0] ?? inner(rec, ["urls", "web-urls", "url"]).map(text)[0];
      if (url) out.URL = url;
      out.abstract = first(rec, "abstract");
      out.note = first(rec, "notes");
      out.language = first(rec, "language");
      const kws = inner(rec, ["keywords", "keyword"]).map(text).filter(Boolean);
      if (kws.length) out.keyword = kws.join(", ");
      out.genre = type === "thesis" || type === "report" ? first(rec, "work-type") : undefined;
      const acc = first(rec, "access-date");
      if (acc) out.accessed = parseDateString(acc);
      if (!out.title && !out.author) { errors.push(`EndNote record ${i + 1} has no title or authors`); return; }
      items.push(normalizeItem(out));
    } catch (e) {
      errors.push(`EndNote record ${i + 1}: ${(e as Error).message}`);
    }
  });
  return { items, errors };
}
