import { describe, it, expect } from "vitest";
import { cleanItem, itemWarnings, decodeEntities, sanitizeHtml, stripSiteName, stripTrailingPeriod, cleanPage, cleanEdition } from "../clean";
import type { CslItem } from "../../types";

const base = (o: Partial<CslItem>): CslItem => ({ id: "x", type: "article-journal", ...o });

describe("decodeEntities / sanitizeHtml", () => {
  it("decodes named, numeric and double-encoded entities", () => {
    expect(decodeEntities("Tom &amp; Jerry")).toBe("Tom & Jerry");
    expect(decodeEntities("It&#39;s &#x2014; ok")).toBe("It's — ok");
    expect(decodeEntities("a&nbsp;b&mdash;c")).toBe("a b—c");
    expect(decodeEntities("AT&amp;amp;T")).toBe("AT&T");
    expect(decodeEntities("Caf&eacute;")).toBe("Café");
    expect(decodeEntities("&unknown; stays")).toBe("&unknown; stays");
  });
  it("keeps the CSL rich-text subset and strips the rest", () => {
    expect(sanitizeHtml("The <em>E. coli</em> genome")).toBe("The <i>E. coli</i> genome");
    expect(sanitizeHtml('<a href="x">Link</a> <strong>bold</strong>')).toBe("Link <b>bold</b>");
    expect(sanitizeHtml("H<sub>2</sub>O and x<sup>2</sup>")).toBe("H<sub>2</sub>O and x<sup>2</sup>");
    expect(sanitizeHtml("<jats:italic>Drosophila</jats:italic> genes")).toBe("<i>Drosophila</i> genes");
    expect(sanitizeHtml('<span class="nocase">iOS</span> apps')).toBe('<span class="nocase">iOS</span> apps');
    expect(sanitizeHtml('<span style="color:red">red</span>')).toBe("red");
    expect(sanitizeHtml("<jats:sc>Nasa</jats:sc>")).toBe('<span style="font-variant:small-caps;">Nasa</span>');
    expect(sanitizeHtml("Broken <i>italic")).toBe("Broken italic");
    expect(sanitizeHtml("a<script>alert(1)</script>b")).toBe("a b");
    expect(sanitizeHtml("p < 0.05 and q > 1")).toBe("p < 0.05 and q > 1");
  });
});

describe("stripSiteName", () => {
  const cases: [string, string[], string | undefined, string][] = [
    ["Coronavirus Live Updates | The New York Times", ["The New York Times"], undefined, "Coronavirus Live Updates"],
    ["Coronavirus Live Updates - The New York Times", [], "https://www.nytimes.com/x", "Coronavirus Live Updates"],
    ["Brexit: What happens now? - BBC News", ["BBC"], undefined, "Brexit: What happens now?"],
    ["Brexit: What happens now? - BBC News", [], "https://www.bbc.co.uk/news/uk-1", "Brexit: What happens now?"],
    ["How to cite a website — Scribbr", ["Scribbr"], undefined, "How to cite a website"],
    ["Wikipedia: Citation needed", [], "https://en.wikipedia.org/wiki/X", "Citation needed"],
    ["Citation needed - Wikipedia", [], "https://en.wikipedia.org/wiki/X", "Citation needed"],
    ["The Guardian view on climate | Editorial | The Guardian", ["The Guardian"], undefined, "The Guardian view on climate | Editorial"],
    ["Climate change: a primer", ["Nature"], undefined, "Climate change: a primer"],
    ["Python: A Language for Everyone", ["Python.org"], undefined, "Python: A Language for Everyone"],
    ["Home | Example", ["Example"], undefined, "Home"],
    ["Sports - ESPN", [], "https://www.espn.com/nba/story", "Sports"],
    ["The Atlantic", ["The Atlantic"], undefined, "The Atlantic"],
    ["Apple unveils new iPhone · TechCrunch", [], "https://techcrunch.com/2020/1", "Apple unveils new iPhone"],
  ];
  for (const [t, names, url, want] of cases) it(t, () => expect(stripSiteName(t, names, url)).toBe(want));
});

describe("small cleaners", () => {
  it("trailing periods", () => {
    expect(stripTrailingPeriod("A study of mice.")).toBe("A study of mice");
    expect(stripTrailingPeriod("Apple Inc.")).toBe("Apple Inc.");
    expect(stripTrailingPeriod("Made in the U.S.")).toBe("Made in the U.S.");
    expect(stripTrailingPeriod("Why?")).toBe("Why?");
    expect(stripTrailingPeriod("And then…")).toBe("And then…");
    expect(stripTrailingPeriod("The <i>Origin</i>.")).toBe("The <i>Origin</i>");
  });
  it("pages", () => {
    expect(cleanPage("pp. 12-19")).toBe("12-19");
    expect(cleanPage("12 - 19")).toBe("12-19");
    expect(cleanPage("12–19")).toBe("12-19");
    expect(cleanPage("p. 5")).toBe("5");
    expect(cleanPage("e1003117")).toBe("e1003117");
    expect(cleanPage("Pages 1-10, 15 - 20")).toBe("1-10, 15-20");
    expect(cleanPage("123-123")).toBe("123");
  });
  it("editions", () => {
    expect(cleanEdition("2nd ed.")).toBe("2");
    expect(cleanEdition("3rd edition")).toBe("3");
    expect(cleanEdition("Second edition")).toBe("2");
    expect(cleanEdition("5")).toBe("5");
    expect(cleanEdition("Revised")).toBe("Revised");
    expect(cleanEdition(4)).toBe(4);
    expect(cleanEdition("2. Aufl.")).toBe("2");
  });
});

describe("cleanItem", () => {
  it("cleans a messy Crossref journal record", () => {
    const out = cleanItem(
      base({
        title: "  THE EFFECT OF   CAFFEINE ON SLEEP QUALITY IN ADULTS.  ",
        "container-title": "JOURNAL OF SLEEP RESEARCH",
        DOI: "https://doi.org/10.1111/JSR.12345",
        page: "pp. 12 - 19",
        volume: "Vol. 29",
        issue: "No. 4",
        ISSN: "0962-1105, 1365-2869",
        author: [{ family: "SMITH", given: "JOHN" }, { family: "Smith", given: "John" }, { family: "O'BRIEN", given: "MARY" }],
        issued: { "date-parts": [["2020", "13"]] },
        abstract: "<jats:p>Abstract We studied <jats:italic>sleep</jats:italic>.</jats:p>",
        note: "",
        keyword: "   ",
      }),
    );
    expect(out.title).toBe("The Effect of Caffeine on Sleep Quality in Adults");
    expect(out["container-title"]).toBe("Journal of Sleep Research");
    expect(out.DOI).toBe("10.1111/jsr.12345");
    expect(out.page).toBe("12-19");
    expect(out.volume).toBe("29");
    expect(out.issue).toBe("4");
    expect(out.ISSN).toBe("0962-1105 1365-2869");
    expect(out.author).toEqual([{ family: "Smith", given: "John" }, { family: "O'Brien", given: "Mary" }]);
    expect(out.issued).toEqual({ "date-parts": [[2020]], season: 1 });
    expect(out.abstract).toBe("We studied <i>sleep</i>.");
    expect("note" in out).toBe(false);
    expect("keyword" in out).toBe(false);
  });

  it("cleans a scraped news page", () => {
    const out = cleanItem(
      {
        id: "n",
        type: "article-newspaper",
        title: "Scientists Find Water on the Moon &#8211; Again | The New York Times",
        "container-title": "The New York Times",
        URL: "https://www.nytimes.com/2020/10/26/science/moon-water.html?utm_source=twitter&smid=tw-share#after-story",
        author: [{ literal: "The New York Times" }, { family: "Chang", given: "Kenneth" }],
        issued: "2020-10-26T15:00:00-04:00" as unknown as CslItem["issued"],
      },
      { siteName: "The New York Times" },
    );
    expect(out.title).toBe("Scientists Find Water on the Moon – Again");
    expect(out.URL).toBe("https://www.nytimes.com/2020/10/26/science/moon-water.html");
    expect(out.author).toEqual([{ family: "Chang", given: "Kenneth" }]);
    expect(out.issued).toEqual({ "date-parts": [[2020, 10, 26]] });
  });

  it("keeps the site as organization author when it's the only author", () => {
    const out = cleanItem({ id: "w", type: "webpage", title: "Coronavirus disease (COVID-19) - World Health Organization", "container-title": "World Health Organization", author: [{ family: "World Health Organization" }] });
    expect(out.author).toEqual([{ literal: "World Health Organization" }]);
    expect(out.title).toBe("Coronavirus disease (COVID-19)");
  });

  it("normalizes ISBN, edition, identifiers and does not mutate input", () => {
    const input: CslItem = { id: "b", type: "book", title: "Pride and Prejudice.", ISBN: "ISBN 978-0-14-143951-8; 0-14-143951-3", edition: "2nd ed.", PMID: "PMID: 123", publisher: "PENGUIN BOOKS" };
    const copy = JSON.parse(JSON.stringify(input));
    const out = cleanItem(input);
    expect(out.ISBN).toBe("9780141439518 0141439513");
    expect(out.edition).toBe("2");
    expect(out.title).toBe("Pride and Prejudice");
    expect(out.PMID).toBe("123");
    expect(out.publisher).toBe("Penguin Books");
    expect(input).toEqual(copy);
  });

  it("cleans names: entities, whitespace, empty names, given-only → literal", () => {
    const out = cleanItem(base({ author: [{ family: "  Garc&iacute;a ", given: "Jos&eacute;  Luis" }, { family: "", given: "" }, { given: "Plato" }] }));
    expect(out.author).toEqual([{ family: "García", given: "José Luis" }, { literal: "Plato" }]);
  });

  it("parses raw/literal dates and drops empty dates", () => {
    expect(cleanItem(base({ issued: { raw: "March 3, 2021" } })).issued).toEqual({ "date-parts": [[2021, 3, 3]] });
    expect(cleanItem(base({ issued: { "date-parts": [[2021, 2, 30]] } })).issued).toEqual({ "date-parts": [[2021, 2]] });
    expect("issued" in cleanItem(base({ issued: { "date-parts": [[""]] } }))).toBe(false);
    expect(cleanItem(base({ issued: { literal: "in press" } })).issued).toEqual({ literal: "in press" });
  });

  it("leaves good data alone", () => {
    const good: CslItem = {
      id: "g", type: "article-journal", title: "Attention is all you need", "container-title": "Advances in Neural Information Processing Systems",
      author: [{ family: "Vaswani", given: "Ashish" }], issued: { "date-parts": [[2017]] }, volume: 30, page: "5998-6008",
    };
    expect(cleanItem(good)).toEqual(good);
  });
});

describe("itemWarnings", () => {
  const msgs = (i: CslItem) => itemWarnings(i).map((w) => w.message);
  it("journal article requirements", () => {
    const m = msgs(base({ title: "X study" }));
    expect(m).toEqual(expect.arrayContaining(["No author", "No journal name", "No publication date", "No volume", "No page range or article number", "No DOI or URL"]));
  });
  it("complete article has no warnings", () => {
    expect(itemWarnings(base({ title: "A", author: [{ family: "A" }], "container-title": "J", issued: { "date-parts": [[2020]] }, volume: 1, page: "1-2", DOI: "10.1000/x" }))).toEqual([]);
  });
  it("book, chapter, webpage, newspaper, thesis", () => {
    expect(msgs({ id: "1", type: "book", title: "T" })).toEqual(expect.arrayContaining(["No author or editor", "No publisher", "No publication date"]));
    expect(msgs({ id: "2", type: "chapter", title: "T", author: [{ family: "A" }] })).toEqual(expect.arrayContaining(["No book title", "No book editor", "No page range", "No publisher"]));
    expect(msgs({ id: "3", type: "webpage", title: "T" })).toEqual(expect.arrayContaining(["No URL", "No website name", "No publication or access date"]));
    expect(msgs({ id: "3b", type: "webpage", title: "T", URL: "https://x.com", "container-title": "X", accessed: { "date-parts": [[2024, 1, 1]] } })).toEqual([]);
    expect(msgs({ id: "4", type: "article-newspaper", title: "T", author: [{ family: "A" }], "container-title": "NYT", issued: { "date-parts": [[2020, 3]] } })).toEqual(["Publication date should include the day"]);
    expect(msgs({ id: "5", type: "thesis", title: "T", author: [{ family: "A" }], issued: { "date-parts": [[2020]] } })).toEqual(["No university", "No thesis type (e.g. Doctoral dissertation)"]);
  });
  it("suspicious values", () => {
    const m = msgs({
      id: "s", type: "webpage", title: "https://example.com/page", URL: "notaurl", "container-title": "Ex",
      issued: { "date-parts": [[new Date().getFullYear() + 5]] }, author: [{ family: "Smith2", given: "J" }], page: "50-12", DOI: "abc", ISBN: "1234567890",
    });
    expect(m).toEqual(expect.arrayContaining([
      "Title looks like a web address", "Publication date is in the future", "Author name contains numbers", "Page range looks reversed", "DOI looks invalid", "ISBN checksum doesn't match", "URL looks invalid",
    ]));
    expect(msgs({ id: "t", type: "webpage", title: "BBC News", "container-title": "BBC News", URL: "https://bbc.com" })).toContain("Title is the same as the site name");
    expect(msgs(base({ title: "A VERY LOUD TITLE INDEED" }))).toContain("Title is in all caps");
    expect(msgs(base({ page: "1234-56" }))).not.toContain("Page range looks reversed");
    expect(msgs(base({ title: "Just a moment..." }))).toContain("Title looks like a placeholder or error page");
  });
});
