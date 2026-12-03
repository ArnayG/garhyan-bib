import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CslItem } from "../../types";
import { BUNDLED_STYLE_IDS } from "../bundled";
import { applyDependent, isValidStyleId, parentIdOf } from "../dependent";
import { CiteEngine, looksTitleCased, prepareItem, sanitizeHtml } from "../engine";
import { POPULAR_STYLES, resolveLocaleCode, searchStyles, styleInfo, type LocalesJson, type StyleIndexRow } from "../styles";
import { CSL_PATH, nodeLoader } from "./nodeLoader";

const create = (id: string, lang?: string, format?: "html" | "text") => CiteEngine.create(id, lang, { loader: nodeLoader, format });

const A: CslItem = { id: "a", type: "article-journal", title: "Zebra stripes and thermoregulation", author: [{ family: "Zimmer", given: "Zoe" }], "container-title": "Journal of Zoology", volume: 3, issue: 1, page: "1-10", issued: { "date-parts": [[2020]] } };
const B: CslItem = { id: "b", type: "book", title: "Aardvarks of Africa", author: [{ family: "Adams", given: "Amy" }, { family: "Baker", given: "Bob" }], publisher: "Penguin", issued: { "date-parts": [[2018]] } };
const C: CslItem = { id: "c", type: "article-journal", title: "Middle matters", author: [{ family: "Miller", given: "Max" }, { family: "Ng", given: "Nora" }, { family: "Ortiz", given: "Olga" }], "container-title": "Science", volume: 1, issued: { "date-parts": [[2021]] } };

describe("numeric styles: citations never change bibliography numbering", () => {
  for (const style of ["ieee", "nlm-citation-sequence", "american-medical-association"]) {
    it(style, async () => {
      const e = await create(style);
      e.setItems([A, B, C]);
      const before = e.bibliography().entries.map((x) => x.text);
      // Preview citations in a different order, repeatedly.
      const cC = e.citation([{ id: "c" }]).text;
      e.citation([{ id: "b" }, { id: "c" }]);
      e.citation([{ id: "c" }], "narrative");
      const cA = e.citation([{ id: "a" }]).text;
      const after = e.bibliography().entries.map((x) => x.text);
      expect(after).toEqual(before);
      // Bibliography order = setItems order; numbers match.
      expect(e.bibliography().entries.map((x) => x.id)).toEqual(["a", "b", "c"]);
      expect(cC).toMatch(/3/);
      expect(cA).toMatch(/1/);
      expect(e.numberOf("c")).toBe(3);
      // A fresh engine (no previews) renders identically.
      const f = await create(style);
      f.setItems([A, B, C]);
      expect(f.bibliography().entries.map((x) => x.text)).toEqual(before);
    });
  }
  it("IEEE narrative: author + number", async () => {
    const e = await create("ieee");
    e.setItems([A, B, C]);
    expect(e.citation([{ id: "c" }], "narrative").text).toBe("Miller et al. [3]");
    expect(e.citation([{ id: "b" }], "narrative").text).toBe("Adams and Baker [2]");
  });
});

describe("pre-formatted sources", () => {
  const P: CslItem = { id: "p", type: "document", _preformatted: "Brown, Carl. <i>Manual Entry</i>. Self-published, 1999.", _intext: "Brown, 1999" };
  const Q: CslItem = { id: "q", type: "document", _preformatted: "Nobody, Ned. Notes on Things. 2001." };
  it("sorted alphabetically in author-date styles, with in-text from _intext", async () => {
    const e = await create("apa");
    e.setItems([A, P, B, Q]);
    const b = e.bibliography();
    expect(b.entries.map((x) => x.id)).toEqual(["b", "p", "q", "a"]);
    expect(b.entries[1].html).toBe("Brown, Carl. <i>Manual Entry</i>. Self-published, 1999.");
    expect(e.citation([{ id: "p" }]).text).toBe("(Brown, 1999)");
    expect(e.citation([{ id: "q" }], "narrative").text).toBe("Nobody");
    expect(e.citation([{ id: "a" }, { id: "p" }]).text).toBe("(Zimmer, 2020; Brown, 1999)");
  });
  it("appended and numbered in numeric styles", async () => {
    const e = await create("ieee");
    e.setItems([P, A, B]);
    const b = e.bibliography();
    expect(b.entries.map((x) => x.id)).toEqual(["a", "b", "p"]);
    expect(b.entries[2].text).toBe("[3] Brown, Carl. Manual Entry. Self-published, 1999.");
    expect(e.citation([{ id: "p" }]).text).toBe("[3]");
  });
  it("pre-formatted HTML is sanitized", async () => {
    const e = await create("apa");
    e.setItems([{ id: "x", type: "document", _preformatted: 'Evil <script>alert(1)</script><i onclick="x()">T</i>.' }]);
    expect(e.bibliography().entries[0].html).toBe("Evil <i>T</i>.");
  });
});

describe("robustness", () => {
  it("bad items surface an error without breaking others", async () => {
    const e = await create("apa");
    const bad = { id: "bad", type: "article-journal", title: "Bad", author: [{ family: "X" }], issued: { "date-parts": [["nonsense"]] }, page: { weird: true } } as unknown as CslItem;
    e.setItems([A, bad, B, { id: "", type: "book" } as CslItem, null as unknown as CslItem]);
    const b = e.bibliography();
    expect(b.entries.filter((x) => !x.error).length).toBeGreaterThanOrEqual(2);
    expect(() => e.citation([{ id: "nope" }])).not.toThrow();
    expect(e.citation([{ id: "nope" }]).error).toBeTruthy();
  });
  it("text output mode", async () => {
    const e = await create("apa", undefined, "text");
    e.setItems([B]);
    const entry = e.bibliography().entries[0];
    expect(entry.html).toBe("Adams, A., &amp; Baker, B. (2018). Aardvarks of Africa. Penguin.");
    expect(entry.text).toBe("Adams, A., & Baker, B. (2018). Aardvarks of Africa. Penguin.");
  });
  it("DOI URLs are normalized and not duplicated", () => {
    const info = styleInfo(readFileSync(path.join(CSL_PATH, "styles/apa.csl"), "utf8"));
    const p = prepareItem({ id: "x", type: "article-journal", DOI: "https://doi.org/10.1/ABC", URL: "https://doi.org/10.1/abc" }, info);
    expect(p.DOI).toBe("10.1/ABC");
    expect(p.URL).toBeUndefined();
  });
  it("only title-cased titles are sentence-cased (sentence-case input keeps proper nouns)", () => {
    expect(looksTitleCased("The Psychology of Prejudice: From Attitudes to Social Action")).toBe(true);
    expect(looksTitleCased("Emotions in storybooks: A comparison of groups in the United States")).toBe(false);
  });
  it("sanitizer keeps citeproc markup only", () => {
    expect(sanitizeHtml('<div class="csl-left-margin">[1]</div><span style="font-variant:small-caps;">X</span><a href="javascript:x">y</a><img src=x onerror=alert(1)>')).toBe(
      '<div class="csl-left-margin">[1]</div><span style="font-variant:small-caps;">X</span>y',
    );
  });
});

describe("notes", () => {
  it("Chicago: full note, short subsequent note, bibliography title", async () => {
    const e = await create("chicago-notes-bibliography");
    e.setItems([B, A]);
    expect(e.info.class).toBe("note");
    expect(e.citation([{ id: "b", locator: "12" }], "note").text).toBe("Amy Adams and Bob Baker, Aardvarks of Africa (Penguin, 2018), 12.");
    expect(e.noteCitation("b", { subsequent: true, locator: "14" }).text).toBe("Adams and Baker, Aardvarks of Africa, 14.");
    // Subsequent-note rendering must not disturb the main engine.
    expect(e.citation([{ id: "b" }], "note").text).toBe("Amy Adams and Bob Baker, Aardvarks of Africa (Penguin, 2018).");
    expect(e.bibliography().title).toBe("Bibliography");
  });
});

describe("bibliography titles and formatting", () => {
  const cases: [string, string][] = [
    ["apa", "References"], ["modern-language-association", "Works Cited"], ["chicago-author-date", "References"],
    ["harvard-cite-them-right", "Reference list"], ["ieee", "References"], ["turabian-notes-bibliography", "Bibliography"],
  ];
  for (const [id, title] of cases) {
    it(id, async () => {
      const e = await create(id);
      e.setItems([A]);
      expect(e.bibliography().title).toBe(title);
    });
  }
  it("generic styles fall back to the locale term", async () => {
    const e = await create("nature");
    e.setItems([A]);
    expect(e.bibliography().title).toBe("References");
    const d = await create("apa", "de-DE");
    d.setItems([A, B]);
    expect(d.bibliography().title).toBe("Referenzen");
    expect(d.citation([{ id: "b" }]).text).toBe("(Adams & Baker, 2018)");
  });
  it("IEEE uses second-field-align; APA hanging indent double-spaced", async () => {
    const i = await create("ieee");
    expect(i.bibliography().format.secondFieldAlign).toBe("flush");
    const a = await create("apa");
    expect(a.bibliography().format).toMatchObject({ hangingIndent: true, lineSpacing: 2 });
  });
});

describe("every bundled style renders", () => {
  it("bundled list matches public/csl/styles", () => {
    const files = readdirSync(path.join(CSL_PATH, "styles")).filter((f) => f.endsWith(".csl")).map((f) => f.slice(0, -4)).sort();
    expect([...BUNDLED_STYLE_IDS].sort()).toEqual(files);
  });
  it("all POPULAR_STYLES are bundled and in the index", () => {
    const index = JSON.parse(readFileSync(path.join(CSL_PATH, "index.json"), "utf8")) as StyleIndexRow[];
    const ids = new Set(index.map((r) => r[0]));
    for (const s of POPULAR_STYLES) {
      expect(BUNDLED_STYLE_IDS as readonly string[]).toContain(s.id);
      expect(ids.has(s.id), s.id).toBe(true);
    }
  });
  for (const id of BUNDLED_STYLE_IDS) {
    it(id, async () => {
      const e = await create(id);
      e.setItems([A, B, C]);
      const b = e.bibliography();
      expect(b.errors).toEqual([]);
      if (e.info.hasBibliography) expect(b.entries.length).toBe(3);
      expect(e.citation([{ id: "a" }]).html.length).toBeGreaterThan(0);
      expect(e.citation([{ id: "b" }], "narrative").html.length).toBeGreaterThan(0);
    });
  }
});

describe("styleInfo", () => {
  const read = (id: string) => readFileSync(path.join(CSL_PATH, "styles", `${id}.csl`), "utf8");
  it("APA", () => {
    const i = styleInfo(read("apa"));
    expect(i).toMatchObject({ id: "apa", class: "in-text", format: "author-date", titleCasing: "sentence", hasBibliography: true });
  });
  it("MLA title case, Chicago note", () => {
    expect(styleInfo(read("modern-language-association")).titleCasing).toBe("title");
    expect(styleInfo(read("chicago-notes-bibliography"))).toMatchObject({ class: "note", format: "note", titleCasing: "title" });
  });
  it("inference for unmapped styles", () => {
    expect(styleInfo(read("the-lancet")).titleCasing).toBe("sentence");
    expect(styleInfo(read("society-of-biblical-literature-fullnote-bibliography")).titleCasing).toBe("title");
  });
  it("resolved Turabian keeps its own title/id", () => {
    const i = styleInfo(read("turabian-notes-bibliography"));
    expect(i.title).toBe("Turabian 9th edition (notes and bibliography)");
    expect(i.id).toBe("turabian-notes-bibliography");
  });
});

describe("dependent styles", () => {
  const dep = `<?xml version="1.0"?><style xmlns="http://purl.org/net/xbiblio/csl" version="1.0" default-locale="en-GB"><info><title>PLOS ONE</title><id>http://www.zotero.org/styles/plos-one</id><link href="http://www.zotero.org/styles/vancouver" rel="independent-parent"/></info></style>`;
  it("parent id and applying title/locale", () => {
    expect(parentIdOf(dep)).toBe("vancouver");
    const out = applyDependent(readFileSync(path.join(CSL_PATH, "styles/ieee.csl"), "utf8"), dep);
    const i = styleInfo(out);
    expect(i.title).toBe("PLOS ONE");
    expect(i.defaultLocale).toBe("en-GB");
    expect(i.format).toBe("numeric");
  });
  it("id validation", () => {
    expect(isValidStyleId("apa")).toBe(true);
    expect(isValidStyleId("../etc/passwd")).toBe(false);
    expect(isValidStyleId("APA")).toBe(false);
  });
});

describe("search", () => {
  const index = JSON.parse(readFileSync(path.join(CSL_PATH, "index.json"), "utf8")) as StyleIndexRow[];
  const top = (q: string) => searchStyles(q, index, 5)[0]?.id;
  it("acronyms jump to the canonical style", () => {
    expect(top("apa")).toBe("apa");
    expect(top("APA")).toBe("apa");
    expect(top("mla")).toBe("modern-language-association");
    expect(top("ama")).toBe("american-medical-association");
    expect(top("ieee")).toBe("ieee");
    expect(top("acs")).toBe("american-chemical-society");
    expect(top("asa")).toBe("american-sociological-association");
    expect(top("cse")).toBe("cse-name-year");
    expect(top("nlm")).toBe("nlm-citation-sequence");
    expect(top("vancouver")).toBe("nlm-citation-sequence");
    expect(top("harvard")).toBe("harvard-cite-them-right");
    expect(top("chicago")).toBe("chicago-notes-bibliography");
    expect(top("turabian")).toBe("turabian-notes-bibliography");
  });
  it("editions and variants", () => {
    expect(top("apa 6")).toBe("apa-6th-edition");
    expect(top("mla 8")).toBe("modern-language-association-8th-edition");
    expect(top("chicago author date")).toBe("chicago-author-date");
  });
  it("journals by full name and abbreviation-ish prefixes", () => {
    expect(top("plos one")).toBe("plos-one");
    expect(top("journal of the american chemical society")).toBe("journal-of-the-american-chemical-society");
    expect(searchStyles("j am chem soc", index, 10).map((r) => r.id)).toContain("journal-of-the-american-chemical-society");
    expect(top("nature")).toBe("nature");
  });
  it("result shape and speed", () => {
    const r = searchStyles("ecology", index, 30);
    expect(r.length).toBe(30);
    expect(r[0]).toMatchObject({ id: expect.any(String), title: expect.any(String), dependent: expect.any(Boolean) });
    const t = performance.now();
    for (let i = 0; i < 50; i++) searchStyles("journal of medical", index);
    expect((performance.now() - t) / 50).toBeLessThan(25);
  });
  it("empty query lists popular styles", () => {
    expect(searchStyles("", index, 3).map((r) => r.id)).toEqual(["apa", "modern-language-association", "chicago-notes-bibliography"]);
  });
});

describe("locale resolution", () => {
  const locales = JSON.parse(readFileSync(path.join(CSL_PATH, "locales.json"), "utf8")) as LocalesJson;
  it("maps tags", () => {
    expect(resolveLocaleCode("de", locales)).toBe("de-DE");
    expect(resolveLocaleCode("pt_BR", locales)).toBe("pt-BR");
    expect(resolveLocaleCode("en-gb", locales)).toBe("en-GB");
    expect(resolveLocaleCode("xx-YY", locales)).toBe("en-US");
    expect(resolveLocaleCode(undefined, locales)).toBe("en-US");
  });
});
