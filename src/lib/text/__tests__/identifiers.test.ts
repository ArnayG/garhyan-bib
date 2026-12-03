import { describe, it, expect } from "vitest";
import {
  detectIdentifier, normalizeDoi, validIsbn, isbn10to13, isbn13to10, normalizeUrl, validIssn, normalizeArxiv, toIsbn13,
} from "../identifiers";

const d = (s: string) => detectIdentifier(s);

describe("normalizeDoi", () => {
  const cases: [string, string | undefined][] = [
    ["10.1038/nature12373", "10.1038/nature12373"],
    ["doi:10.1038/NATURE12373", "10.1038/nature12373"],
    ["DOI: 10.1016/j.cell.2020.02.052.", "10.1016/j.cell.2020.02.052"],
    ["https://doi.org/10.1126/science.aaa8415", "10.1126/science.aaa8415"],
    ["http://dx.doi.org/10.1037/0003-066X.59.1.29", "10.1037/0003-066x.59.1.29"],
    ["https://link.springer.com/article/10.1007/s00134-020-06294-x", "10.1007/s00134-020-06294-x"],
    ["https://onlinelibrary.wiley.com/doi/full/10.1002/anie.202004318", "10.1002/anie.202004318"],
    ["https://onlinelibrary.wiley.com/doi/epdf/10.1111/j.1467-9280.2008.02106.x", "10.1111/j.1467-9280.2008.02106.x"],
    ["https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0230405", "10.1371/journal.pone.0230405"],
    ["https://journals.plos.org/plosmedicine/article/file?id=10.1371/journal.pmed.1003117&type=printable", "10.1371/journal.pmed.1003117"],
    ["https://www.frontiersin.org/articles/10.3389/fpsyg.2020.01234/full", "10.3389/fpsyg.2020.01234"],
    ["https://www.tandfonline.com/doi/abs/10.1080/02699931.2011.628301", "10.1080/02699931.2011.628301"],
    ["https://dl.acm.org/doi/pdf/10.1145/3313831.3376727", "10.1145/3313831.3376727"],
    ["https://www.pnas.org/doi/10.1073/pnas.2004168117#sec-1", "10.1073/pnas.2004168117"],
    ["https://www.biorxiv.org/content/10.1101/2020.03.22.002386v3.full.pdf", "10.1101/2020.03.22.002386"],
    ["https://www.medrxiv.org/content/10.1101/2020.04.14.20062463v2", "10.1101/2020.04.14.20062463"],
    ["https://doi.org/10.1016/S0140-6736(20)30183-5", "10.1016/s0140-6736(20)30183-5"],
    ["(see doi:10.1016/S0140-6736(20)30183-5)", "10.1016/s0140-6736(20)30183-5"],
    ["https://doi.org/10.1016%2Fj.cell.2020.02.052", "10.1016/j.cell.2020.02.052"],
    ["https://www.nature.com/articles/s41586-020-2012-7", "10.1038/s41586-020-2012-7"],
    ["https://journals.sagepub.com/doi/10.1177/0956797611417632?utm_source=x", "10.1177/0956797611417632"],
    ["https://doi.org/10.1002/(SICI)1097-4571(199806)49:8<693::AID-ASI4>3.0.CO;2-0", "10.1002/(sici)1097-4571(199806)49:8"],
    ["10.5555/12345678,", "10.5555/12345678"],
    ["https://academic.oup.com/nar/article/49/D1/D10/6018440", undefined],
    ["no doi here", undefined],
  ];
  for (const [input, want] of cases) it(input, () => expect(normalizeDoi(input)).toBe(want));
  it("keeps SICI DOIs intact when not from a URL", () => {
    expect(normalizeDoi("10.1002/(SICI)1097-4571(199806)49:8<693::AID-ASI4>3.0.CO;2-0")).toBe("10.1002/(sici)1097-4571(199806)49:8");
  });
});

describe("ISBN", () => {
  it("validates checksums", () => {
    expect(validIsbn("0-306-40615-2")).toBe(true);
    expect(validIsbn("0306406153")).toBe(false);
    expect(validIsbn("978-0-306-40615-7")).toBe(true);
    expect(validIsbn("978 0 306 40615 7")).toBe(true);
    expect(validIsbn("9780306406158")).toBe(false);
    expect(validIsbn("ISBN 0-8044-2957-X")).toBe(true);
    expect(validIsbn("ISBN-13: 978-1-4028-9462-6")).toBe(true);
    expect(validIsbn("isbn:080442957x")).toBe(true);
    expect(validIsbn("1234567890123")).toBe(false);
    expect(validIsbn("")).toBe(false);
    expect(validIsbn("hello 0306406152")).toBe(false);
  });
  it("converts 10↔13", () => {
    expect(isbn10to13("0-306-40615-2")).toBe("9780306406157");
    expect(isbn10to13("080442957X")).toBe("9780804429573");
    expect(isbn13to10("978-0-306-40615-7")).toBe("0306406152");
    expect(isbn13to10("9780804429573")).toBe("080442957X");
    expect(isbn13to10("9791034304000")).toBeUndefined();
    expect(toIsbn13("0306406152")).toBe("9780306406157");
    expect(toIsbn13("garbage")).toBeUndefined();
  });
});

describe("ISSN", () => {
  it("validates", () => {
    expect(validIssn("0028-0836")).toBe(true);
    expect(validIssn("1476-4687")).toBe(true);
    expect(validIssn("0378-5955")).toBe(true);
    expect(validIssn("2049-3630")).toBe(true);
    expect(validIssn("0028-0837")).toBe(false);
  });
});

describe("arXiv", () => {
  it("normalizes", () => {
    expect(normalizeArxiv("arXiv:2101.00001v2")).toBe("2101.00001v2");
    expect(normalizeArxiv("https://arxiv.org/abs/1706.03762")).toBe("1706.03762");
    expect(normalizeArxiv("https://arxiv.org/pdf/1706.03762v7.pdf")).toBe("1706.03762v7");
    expect(normalizeArxiv("hep-th/9901001")).toBe("hep-th/9901001");
    expect(normalizeArxiv("arXiv:math.GT/0309136")).toBe("math.GT/0309136");
    expect(normalizeArxiv("1234.5678")).toBe(undefined); // month 34 invalid
  });
});

describe("detectIdentifier", () => {
  const cases: [string, string, string][] = [
    ["10.1038/nature12373", "doi", "10.1038/nature12373"],
    ["  https://doi.org/10.1038/nature12373  ", "doi", "10.1038/nature12373"],
    ["doi.org/10.1093/ajae/aaq063", "doi", "10.1093/ajae/aaq063"],
    ["https://onlinelibrary.wiley.com/doi/abs/10.1111/1467-8551.12171", "doi", "10.1111/1467-8551.12171"],
    ["https://doi.org/10.48550/arXiv.1706.03762", "arxiv", "1706.03762"],
    ["arXiv:1706.03762", "arxiv", "1706.03762"],
    ["2101.00001v2", "arxiv", "2101.00001v2"],
    ["arxiv.org/abs/hep-th/9901001v3", "arxiv", "hep-th/9901001v3"],
    ["hep-th/9901001", "arxiv", "hep-th/9901001"],
    ["PMID: 32015507", "pmid", "32015507"],
    ["pmid 32015507", "pmid", "32015507"],
    ["https://pubmed.ncbi.nlm.nih.gov/32015507/", "pmid", "32015507"],
    ["https://www.ncbi.nlm.nih.gov/pubmed/32015507", "pmid", "32015507"],
    ["PMC7092803", "pmcid", "PMC7092803"],
    ["https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7092803/", "pmcid", "PMC7092803"],
    ["https://pmc.ncbi.nlm.nih.gov/articles/PMC7092803/", "pmcid", "PMC7092803"],
    ["978-0-306-40615-7", "isbn", "9780306406157"],
    ["ISBN 0-8044-2957-X", "isbn", "080442957X"],
    ["ISBN: 9780141439518", "isbn", "9780141439518"],
    ["https://www.amazon.com/Pride-Prejudice-Penguin-Classics-Austen/dp/0141439513/ref=sr_1_1", "isbn", "0141439513"],
    ["https://www.goodreads.com/book/isbn/9780141439518", "isbn", "9780141439518"],
    ["https://openlibrary.org/isbn/9780141439518", "isbn", "9780141439518"],
    ["ISSN 0028-0836", "issn", "0028-0836"],
    ["1476-4687", "issn", "1476-4687"],
    ["https://www.nytimes.com/2020/03/11/health/coronavirus-pandemic.html?utm_source=twitter#comments", "url", "https://www.nytimes.com/2020/03/11/health/coronavirus-pandemic.html"],
    ["nytimes.com/2020/03/11/health/coronavirus.html", "url", "https://nytimes.com/2020/03/11/health/coronavirus.html"],
    ["www.bbc.co.uk/news/world-51235105", "url", "https://www.bbc.co.uk/news/world-51235105"],
    ["en.wikipedia.org", "url", "https://en.wikipedia.org/"],
    ["https://www.amazon.com/dp/B08N5WRWNW", "url", "https://www.amazon.com/dp/B08N5WRWNW"],
    ["The structure of scientific revolutions", "search", "The structure of scientific revolutions"],
    ["node.js", "search", "node.js"],
    ["Smith 2020 climate change", "search", "Smith 2020 climate change"],
    ["32015507", "search", "32015507"],
    ["e.g. something", "search", "e.g. something"],
    ["jane@example.com", "search", "jane@example.com"],
  ];
  for (const [input, kind, value] of cases) {
    it(`${input} → ${kind}`, () => expect(d(input)).toEqual({ kind, value }));
  }
  it("does not treat long prose containing a DOI as a DOI lookup", () => {
    expect(d("Smith, J. (2020). A study of things. Journal of Stuff, 4, 1-10. https://doi.org/10.1000/xyz123").kind).toBe("search");
  });
});

describe("normalizeUrl", () => {
  it("strips tracking params but keeps meaningful ones", () => {
    expect(normalizeUrl("https://example.com/a?id=5&utm_source=tw&utm_medium=social&fbclid=abc")).toBe("https://example.com/a?id=5");
    expect(normalizeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=xyz")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(normalizeUrl("https://Example.COM:443/Path#section")).toBe("https://example.com/Path");
    expect(normalizeUrl("https://x.com/a?gclid=1")).toBe("https://x.com/a");
  });
  it("resolves AMP variants", () => {
    expect(normalizeUrl("https://www.google.com/amp/s/www.bbc.com/news/amp/world-123")).toBe("https://www.bbc.com/news/world-123");
    expect(normalizeUrl("https://amp.theguardian.com/world/2020/mar/11/who-pandemic")).toBe("https://theguardian.com/world/2020/mar/11/who-pandemic");
    expect(normalizeUrl("https://www.example.com/story.amp.html")).toBe("https://www.example.com/story.html");
    expect(normalizeUrl("https://www.example.com/2020/01/story/amp/")).toBe("https://www.example.com/2020/01/story/");
    expect(normalizeUrl("https://example.com/story?outputType=amp")).toBe("https://example.com/story");
    expect(normalizeUrl("https://en.m.wikipedia.org/wiki/Citation")).toBe("https://en.wikipedia.org/wiki/Citation");
  });
  it("compare mode canonicalizes aggressively", () => {
    const a = normalizeUrl("http://www.example.com/path/?b=2&a=1#x", { forCompare: true });
    const b = normalizeUrl("https://example.com/path?a=1&b=2", { forCompare: true });
    expect(a).toBe(b);
    expect(normalizeUrl("https://example.com/index.html", { forCompare: true })).toBe(normalizeUrl("example.com", { forCompare: true }));
  });
  it("adds a scheme and leaves junk alone", () => {
    expect(normalizeUrl("nytimes.com/section/world")).toBe("https://nytimes.com/section/world");
    expect(normalizeUrl("not a url")).toBe("not a url");
    expect(normalizeUrl("")).toBe("");
  });
});
