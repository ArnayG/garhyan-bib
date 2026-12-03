import { describe, expect, it } from "vitest";
import { detectFormat, importText } from "../import";
import { latexToUnicode } from "../latex";
import { parseBibtexName } from "../bibtex";
import { parseDateString } from "../normalize";
import { BIBLATEX, GOOGLE_SCHOLAR, NBIB, RIS_ENDNOTE, RIS_PUBMED, RIS_ZOTERO, ZOTERO_BIBTEX } from "./fixtures";


describe("LaTeX decoding", () => {
  it("decodes accents and specials", () => {
    expect(latexToUnicode(`{\\"O}sterreich \\& M{\\"u}ller`)).toBe("Österreich & Müller");
    expect(latexToUnicode(`Erd\\H{o}s, \\v{C}ech, Ga\\ss, \\'{e}t\\'e, \\c{c}a, {\\aa}ngstr{\\"o}m`)).toBe("Erdős, Čech, Gaß, été, ça, ångström");
    expect(latexToUnicode(`na\\"{\\i}ve \\~n \\'\\i`)).toBe("naïve ñ í");
    expect(latexToUnicode("pages 1--10 and---yes ``quoted''")).toBe("pages 1–10 and—yes “quoted”");
    expect(latexToUnicode("50\\% of \\$5 \\#1 a\\_b")).toBe("50% of $5 #1 a_b");
    expect(latexToUnicode("The {DNA} of {{COVID}-19}")).toBe("The DNA of COVID-19");
    expect(latexToUnicode("$\\alpha$-helix and H$_2$O")).toBe("α-helix and H<sub>2</sub>O");
  });
  it("maps formatting to CSL rich text", () => {
    expect(latexToUnicode("\\textit{Homo sapiens} and {\\em E. coli} \\textsc{Nasa}")).toBe(
      '<i>Homo sapiens</i> and <i>E. coli</i> <span style="font-variant:small-caps;">Nasa</span>',
    );
    expect(latexToUnicode("\\textit{x}", { markup: false })).toBe("x");
  });
});

describe("BibTeX names", () => {
  it("handles the three forms, particles, suffixes and organisations", () => {
    expect(parseBibtexName("Donald E. Knuth")).toEqual({ family: "Knuth", given: "Donald E." });
    expect(parseBibtexName("Knuth, Donald E.")).toEqual({ family: "Knuth", given: "Donald E." });
    expect(parseBibtexName("Ludwig van Beethoven")).toEqual({ family: "Beethoven", given: "Ludwig", "non-dropping-particle": "van" });
    expect(parseBibtexName("van der Berg, Anna")).toEqual({ family: "Berg", given: "Anna", "non-dropping-particle": "van der" });
    expect(parseBibtexName("King, Jr, Martin Luther")).toEqual({ family: "King", given: "Martin Luther", suffix: "Jr" });
    expect(parseBibtexName("{World Health Organization}")).toEqual({ literal: "World Health Organization" });
    expect(parseBibtexName(`M{\\"u}ller, J{\\"o}rg`)).toEqual({ family: "Müller", given: "Jörg" });
    expect(parseBibtexName("{Barnes and Noble}, Inc")).toEqual({ family: "Barnes and Noble", given: "Inc" });
  });
});

describe("dates", () => {
  it("parses common formats", () => {
    expect(parseDateString("2021-04-05")).toEqual({ "date-parts": [[2021, 4, 5]] });
    expect(parseDateString("2020/03/04/")).toEqual({ "date-parts": [[2020, 3, 4]] });
    expect(parseDateString("2020///")).toEqual({ "date-parts": [[2020]] });
    expect(parseDateString("2020 Mar 4")).toEqual({ "date-parts": [[2020, 3, 4]] });
    expect(parseDateString("2019 Mar-Apr")).toEqual({ "date-parts": [[2019, 3], [2019, 4]] });
    expect(parseDateString("2018 Spring")).toEqual({ "date-parts": [[2018]], season: 1 });
    expect(parseDateString("March 3, 2021")).toEqual({ "date-parts": [[2021, 3, 3]] });
    expect(parseDateString("2020/2021")).toEqual({ "date-parts": [[2020], [2021]] });
    expect(parseDateString("in press")).toEqual({ literal: "in press" });
  });
});




describe("BibTeX import", () => {
  it("parses Google Scholar BibTeX", async () => {
    const r = await importText(GOOGLE_SCHOLAR);
    expect(r.format).toBe("bibtex");
    expect(r.errors).toEqual([]);
    expect(r.items).toHaveLength(4);
    const [a, b, c, d] = r.items;
    expect(a.type).toBe("article-journal");
    expect(a["container-title"]).toBe("nature");
    expect(a.page).toBe("436-444");
    expect(a.issue).toBe("7553");
    expect(a.issued).toEqual({ "date-parts": [[2015]] });
    expect(a.author?.[2]).toEqual({ family: "Hinton", given: "Geoffrey" });
    expect(a["citation-key"]).toBe("lecun2015deep");
    expect(b.type).toBe("paper-conference");
    expect(b["container-title"]).toBe("Advances in neural information processing systems");
    expect(b.author?.[6]).toEqual({ family: "Kaiser", given: "Łukasz" });
    expect(c.type).toBe("book");
    expect(d.type).toBe("thesis");
    expect(d.publisher).toBe("Stanford University");
    expect(d.genre).toBe("Doctoral dissertation");
    expect(new Set(r.items.map((x) => x.id)).size).toBe(4);
  });

  it("parses Zotero BibTeX with accents, month macros and urldate", async () => {
    const r = await importText(ZOTERO_BIBTEX);
    expect(r.errors).toEqual([]);
    const [a, b, c] = r.items;
    expect(a.title).toBe("The DNA of Österreich: A Study & more");
    expect(a["title-short"]).toBe("The DNA of Österreich");
    expect(a.author).toEqual([
      { family: "Müller", given: "Jörg" },
      { family: "Berg", given: "Anna", "non-dropping-particle": "van der" },
      { literal: "World Health Organization" },
    ]);
    expect(a.issued).toEqual({ "date-parts": [[2020, 3]] });
    expect(a.accessed).toEqual({ "date-parts": [[2022, 1, 2]] });
    expect(a.URL).toBe("https://example.com/a_b?x=1&y=2");
    expect(a.DOI).toBe("10.1000/xyz123");
    expect(a.abstract).toBe("An abstract with 50% things.");
    expect(a.keyword).toBe("genetics, austria");
    expect(b["publisher-place"]).toBe("New York");
    expect(String(b.ISBN).replace(/-/g, "")).toBe("9780306406157");
    expect(c.type).toBe("webpage");
    expect(c["container-title"]).toBe("Example Site");
    expect(c.accessed).toEqual({ "date-parts": [[2023, 5, 6]] });
  });

  it("parses BibLaTeX dates, crossref, macros, eprints", async () => {
    const r = await importText(BIBLATEX);
    expect(r.errors).toEqual([]);
    const byKey = Object.fromEntries(r.items.map((i) => [i["citation-key"], i]));
    expect(byKey.site2021.type).toBe("webpage");
    expect(byKey.site2021.issued).toEqual({ "date-parts": [[2021, 4, 5]] });
    expect(byKey.site2021.accessed).toEqual({ "date-parts": [[2022, 1, 2]] });
    expect(byKey.site2021["container-title"]).toBe("Example Org");
    expect(byKey.art2019.title).toBe("An article: With a subtitle");
    expect(byKey.art2019["container-title"]).toBe("Journal Title");
    expect(byKey.art2019.issue).toBe("2");
    expect(byKey.art2019.issued).toEqual({ "date-parts": [[2019, 7]] });
    expect(byKey.art2019.PMID).toBe("1234567");
    const p = byKey.conf2020paper;
    expect(p.type).toBe("paper-conference");
    expect(p["container-title"]).toBe("Proceedings of the Conference");
    expect(p.publisher).toBe("IEEE Press");
    expect(p["publisher-place"]).toBe("Berlin");
    expect(p.editor).toEqual([{ family: "Chair", given: "Big" }]);
    expect(p.issued).toEqual({ "date-parts": [[2020]] });
    expect(byKey.arxivpaper.type).toBe("article");
    expect(byKey.arxivpaper.number).toBe("arXiv:2101.00001");
    expect(byKey.arxivpaper.URL).toBe("https://arxiv.org/abs/2101.00001");
  });

  it("collects per-entry errors without failing the import", async () => {
    const bad = `@article{good1, title={One}, year=2001}
@article{bad, title={unterminated, year=2002
@article{good2, title="Two", year=2003}
@comment{ignored @article{x}}
@preamble{"\\newcommand{\\noopsort}[1]{}"}`;
    const r = await importText(bad);
    expect(r.items.map((i) => i.title)).toEqual(["One", "Two"]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/line 2/);
  });

  it("ignores stray @ outside entries and is fast on large files", async () => {
    const r = await importText(`Contact me @ home or a@b.com\n@book{b1, title={Ok}, year=2000}`);
    expect(r.errors).toEqual([]);
    expect(r.items).toHaveLength(1);
    const big = Array.from({ length: 3000 }, (_, i) => `@article{k${i},\n  title = {Title number ${i}},\n  author = {Doe, Jane and Roe, R.},\n  journal = {J},\n  year = {2001},\n  pages = {1--2}\n}`).join("\n\n");
    const t0 = Date.now();
    const many = await importText(big);
    expect(many.items).toHaveLength(3000);
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it("handles parentheses entries, quoted values, concatenation and comments", async () => {
    const r = await importText(`% a comment
@string(first = "Hello")
@Article(k1,
  Title = first # " {World}",
  Author = "O'Neil, Cathy",
  Year = 2016,
  Month = "Sep"
)`);
    expect(r.errors).toEqual([]);
    expect(r.items[0].title).toBe("Hello World");
    expect(r.items[0].author).toEqual([{ family: "O'Neil", given: "Cathy" }]);
    expect(r.items[0].issued).toEqual({ "date-parts": [[2016, 9]] });
  });
});




describe("RIS import", () => {
  it("parses Zotero RIS", async () => {
    const r = await importText(RIS_ZOTERO);
    expect(r.format).toBe("ris");
    expect(r.errors).toEqual([]);
    const [a, b, c] = r.items;
    expect(a.type).toBe("article-journal");
    expect(a.author).toEqual([{ family: "Smith", given: "John" }, { family: "Doe", given: "Jane A." }]);
    expect(a["container-title"]).toBe("Journal of Examples");
    expect(a.issued).toEqual({ "date-parts": [[2020, 3, 4]] });
    expect(a.accessed).toEqual({ "date-parts": [[2021, 1, 2]] });
    expect(a.DOI).toBe("10.1234/abc.567");
    expect(a.page).toBe("100-110");
    expect(a.ISSN).toBe("1234-5678");
    expect(a.abstract).toBe("An abstract that continues.");
    expect(a.keyword).toBe("one, two");
    expect(b.type).toBe("book");
    expect(b.ISBN).toBe("9780306406157");
    expect(b["number-of-pages"]).toBe("320");
    expect(String(b.edition)).toMatch(/^3/);
    expect(c.type).toBe("chapter");
    expect(c.editor).toEqual([{ family: "Editor", given: "E." }]);
    expect(c["container-title"]).toBe("The Edited Book");
  });

  it("parses EndNote RIS", async () => {
    const r = await importText(RIS_ENDNOTE);
    expect(r.errors).toEqual([]);
    const [web, news, thesis] = r.items;
    expect(web.type).toBe("webpage");
    expect(web.author).toEqual([{ literal: "Organization Name" }]);
    expect(web.issued).toEqual({ "date-parts": [[2019]] });
    expect(web.accessed).toEqual({ "date-parts": [[2020, 3, 5]] });
    expect(news.type).toBe("article-newspaper");
    expect(news.issued).toEqual({ "date-parts": [[2018, 3, 3]] });
    expect(news.DOI).toBe("10.5555/newsdoi");
    expect(news.author).toEqual([{ family: "Reporter", given: "R" }]);
    expect(thesis.type).toBe("thesis");
    expect(thesis.genre).toBe("Doctoral dissertation");
  });

  it("parses PubMed RIS", async () => {
    const r = await importText(RIS_PUBMED);
    const [a] = r.items;
    expect(a.ISSN).toBe("1476-4687");
    expect(a.issued).toEqual({ "date-parts": [[2021, 5]] });
    expect(a.DOI).toBe("10.1038/s41586-021-00001-1");
    expect(a.archive).toBeUndefined();
  });
});


describe("PubMed NBIB import", () => {
  it("parses MEDLINE records", async () => {
    const r = await importText(NBIB);
    expect(r.format).toBe("nbib");
    expect(r.errors).toEqual([]);
    expect(r.items).toHaveLength(2);
    const [a, b] = r.items;
    expect(a.title).toBe("A very long title that wraps onto the next line");
    expect(a.author).toEqual([
      { family: "Berg", given: "Jan Willem", "non-dropping-particle": "van den" },
      { family: "O'Brien", given: "Mary" },
      { literal: "Example Consortium" },
    ]);
    expect(a.page).toBe("1234-1239");
    expect(a.DOI).toBe("10.1016/j.example.2019.01.001");
    expect(a.issued).toEqual({ "date-parts": [[2019, 9]] });
    expect(a["container-title"]).toBe("Journal of examples");
    expect(a["container-title-short"]).toBe("J Example");
    expect(a.ISSN).toBe("1234-5678");
    expect(a.PMID).toBe("31452104");
    expect(a.PMCID).toBe("PMC6543210");
    expect(a.language).toBe("en");
    expect(a.abstract).toBe("Background: something. More abstract.");
    expect(b.author).toEqual([{ family: "Smith", given: "J." }]);
    expect(b.issued).toEqual({ "date-parts": [[2018, 3, 15]] });
  });
});

describe("CSL-JSON import", () => {
  it("handles Zotero/Mendeley quirks", async () => {
    const json = JSON.stringify([
      {
        id: "http://zotero.org/users/1/items/ABC",
        type: "article-journal",
        title: "Zotero item",
        "container-title": "Journal",
        author: [{ family: "Doe", given: "Jane" }, { literal: "Org" }],
        issued: { "date-parts": [["2019", "3", ""]] },
        accessed: { raw: "2020-01-05" },
        journalAbbreviation: "J.",
        shortTitle: "Zotero",
        note: "Citation Key: doe2019\nOther note",
        DOI: "https://doi.org/10.1/ABC",
      },
      {
        id: "ITEM-1",
        type: "journal-article",
        title: "Mendeley item",
        author: [{ "dropping-particle": "", family: "Smith", given: "J", "non-dropping-particle": "", "parse-names": false, suffix: "" }],
        issued: { "date-parts": [["2015"]] },
        _graph: [{ type: "@else" }],
      },
      { type: "book", title: "Book with string author", author: "Jane Austen", issued: "1813" },
      { type: "nonsense-type", title: "Weird type" },
    ]);
    const r = await importText(json);
    expect(r.format).toBe("csl-json");
    expect(r.errors).toEqual([]);
    const [z, m, b, w] = r.items;
    expect(z.id).not.toBe("http://zotero.org/users/1/items/ABC");
    expect(z.issued).toEqual({ "date-parts": [[2019, 3]] });
    expect(z.accessed).toEqual({ "date-parts": [[2020, 1, 5]] });
    expect(z["container-title-short"]).toBe("J.");
    expect(z["title-short"]).toBe("Zotero");
    expect(z["citation-key"]).toBe("doe2019");
    expect(z.note).toBe("Other note");
    expect(z.DOI).toBe("10.1/ABC");
    expect(m.type).toBe("article-journal");
    expect(m.author).toEqual([{ family: "Smith", given: "J", "parse-names": false }]);
    expect(m._graph).toBeUndefined();
    expect(b.author).toEqual([{ family: "Austen", given: "Jane" }]);
    expect(b.issued).toEqual({ "date-parts": [[1813]] });
    expect(w.type).toBe("document");
  });

  it("accepts a single object and wrapped items", async () => {
    expect((await importText(`{"type":"book","title":"One"}`)).items).toHaveLength(1);
    expect((await importText(`{"items":[{"type":"book","title":"A"},{"type":"book","title":"B"}]}`)).items).toHaveLength(2);
    const bad = await importText(`[{"type":"book","title":"x"`);
    expect(bad.items).toHaveLength(0);
    expect(bad.errors[0]).toMatch(/JSON/);
  });
});

describe("EndNote XML import", () => {
  it("parses records", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><xml><records><record><ref-type name="Journal Article">17</ref-type>
<contributors><authors><author><style face="normal" font="default" size="100%">Smith, John</style></author><author>Doe, J.</author></authors></contributors>
<titles><title><style face="normal">An &amp; title</style></title><secondary-title>Journal X</secondary-title></titles>
<pages>1-5</pages><volume>3</volume><number>2</number><dates><year>2010</year><pub-dates><date>Jan</date></pub-dates></dates>
<electronic-resource-num>10.1000/endnote</electronic-resource-num><urls><related-urls><url>https://x.org</url></related-urls></urls></record></records></xml>`;
    const r = await importText(xml);
    expect(r.format).toBe("endnote-xml");
    const [a] = r.items;
    expect(a.title).toBe("An & title");
    expect(a.author).toEqual([{ family: "Smith", given: "John" }, { family: "Doe", given: "J." }]);
    expect(a["container-title"]).toBe("Journal X");
    expect(a.issued).toEqual({ "date-parts": [[2010, 1]] });
    expect(a.DOI).toBe("10.1000/endnote");
  });
});

describe("identifier lists", () => {
  it("returns identifiers for lookup", async () => {
    const r = await importText(`10.1038/nature14539
https://doi.org/10.1145/3065386
978-0-306-40615-7
PMID: 31452104
PMC6543210
arXiv:1706.03762
2101.00001
https://www.example.com/article?id=3
`);
    expect(r.format).toBe("identifiers");
    expect(r.items).toEqual([]);
    expect(r.identifiers).toHaveLength(8);
    expect(r.errors).toEqual([]);
  });
  it("reports unrecognised lines", async () => {
    const r = await importText("10.1000/abc\n10.2000/def\nnot an id at all");
    expect(r.identifiers).toEqual(["10.1000/abc", "10.2000/def"]);
    expect(r.errors).toHaveLength(1);
  });
  it("flags unknown text", async () => {
    const r = await importText("Smith 2020 climate change paper");
    expect(r.format).toBe("unknown");
    expect(r.errors).toHaveLength(1);
  });
  it("detects formats", () => {
    expect(detectFormat("  @article{x, title={y}}")).toBe("bibtex");
    expect(detectFormat("TY  - JOUR\nER  - ")).toBe("ris");
    expect(detectFormat("PMID- 1\nTI  - x")).toBe("nbib");
    expect(detectFormat("[]")).toBe("csl-json");
  });
});

