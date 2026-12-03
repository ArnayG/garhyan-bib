import { describe, expect, it } from "vitest";
import { crossrefToCsl, mapCrossrefType, dataciteToCsl } from "../doi";
import { parseArxivAtom, parseArxivId } from "../arxiv";
import { normalizeEdition, isbn10to13, isbn13to10, validIsbnChecksum } from "../isbn";
import { fixPubmedJournal, fixPubmedTitle } from "../pubmed";
import { cleanUrl, dateFromUrl, doiFromUrl, identifierFromUrl, stripSiteFromTitle, titleFromUrl, youtubeId, registrableDomain, prettifyDomain } from "../sites";
import { rankCandidates, looksLikeCitation, type Candidate } from "../search";
import { detect } from "../index";
import { finalize } from "../util";

describe("Crossref conversion", () => {
  it("handles arrays, JATS, ALL CAPS, article-number, subtitle, ISSN types", () => {
    const { item } = crossrefToCsl({
      type: "journal-article",
      title: ["THE EFFECT OF <jats:italic>E. COLI</jats:italic> ON STUFF"],
      subtitle: ["a review"],
      "container-title": ["Journal of Things"],
      "short-container-title": ["J. Things"],
      author: [{ given: "Ann", family: "Lee" }, { name: "WHO Consortium" }],
      "published-print": { "date-parts": [[2020, 3]] },
      issued: { "date-parts": [[2019, 12, 1]] },
      "article-number": "e1234",
      "issn-type": [{ value: "1111-2222", type: "electronic" }, { value: "3333-4444", type: "print" }],
      DOI: "10.1234/ABC",
    });
    expect(item.type).toBe("article-journal");
    expect(item.title).not.toMatch(/jats|<|THE EFFECT/);
    expect(item.title).toMatch(/: a review$/i);
    expect(item["container-title"]).toBe("Journal of Things");
    expect(item["container-title-short"]).toBe("J. Things");
    expect(item.author).toEqual([{ family: "Lee", given: "Ann" }, { literal: "WHO Consortium" }]);
    expect(item.issued).toEqual({ "date-parts": [[2020, 3]] });
    expect(item.page).toBe("e1234");
    expect(item.ISSN).toBe("3333-4444");
    expect(item.DOI).toBe("10.1234/abc");
    expect(item.URL).toBe("https://doi.org/10.1234/abc");
  });
  it("maps types", () => {
    expect(mapCrossrefType("proceedings-article")).toBe("paper-conference");
    expect(mapCrossrefType("book-chapter")).toBe("chapter");
    expect(mapCrossrefType("dissertation")).toBe("thesis");
    expect(mapCrossrefType("posted-content")).toBe("article");
    expect(mapCrossrefType("monograph")).toBe("book");
    expect(mapCrossrefType("dataset")).toBe("dataset");
  });
  it("preprints get genre and server", () => {
    const { item, warnings } = crossrefToCsl({ type: "posted-content", subtype: "preprint", title: "X", DOI: "10.1101/2020.01.01.123456", institution: [{ name: "bioRxiv" }], posted: { "date-parts": [[2020, 1, 2]] }, relation: { "is-preprint-of": [{ "id-type": "doi", id: "10.1/pub" }] } });
    expect(item.genre).toBe("Preprint");
    expect(item.publisher).toBe("bioRxiv");
    expect(item.issued).toEqual({ "date-parts": [[2020, 1, 2]] });
    expect(warnings[0]).toMatch(/10\.1\/pub/);
  });
  it("chapters split series and book title", () => {
    const { item } = crossrefToCsl({ type: "book-chapter", title: ["Ch"], "container-title": ["Lecture Notes in Computer Science", "Computer Vision – ECCV 2020"] });
    expect(item["container-title"]).toBe("Computer Vision – ECCV 2020");
    expect(item["collection-title"]).toBe("Lecture Notes in Computer Science");
  });
  it("DataCite attributes", () => {
    const item = dataciteToCsl({ doi: "10.5281/ZENODO.1", titles: [{ title: "Tool" }], creators: [{ name: "Doe, Jane", nameType: "Personal", givenName: "Jane", familyName: "Doe" }, { name: "ACME Lab" }], publisher: "Zenodo", publicationYear: 2021, types: { resourceTypeGeneral: "Software" }, version: "1.2" });
    expect(item.type).toBe("software");
    expect(item.author).toEqual([{ family: "Doe", given: "Jane" }, { literal: "ACME Lab" }]);
    expect(item.version).toBe("1.2");
  });
});

describe("arXiv", () => {
  it("parses ids", () => {
    expect(parseArxivId("arXiv:1706.03762v5")).toBe("1706.03762v5");
    expect(parseArxivId("https://arxiv.org/pdf/1706.03762.pdf")).toBe("1706.03762");
    expect(parseArxivId("hep-th/9901001")).toBe("hep-th/9901001");
    expect(parseArxivId("hello")).toBeUndefined();
  });
  it("parses Atom", () => {
    const xml = `<feed><entry><id>http://arxiv.org/abs/2101.00001v2</id><title>A  Title
      Here</title><published>2021-01-01T00:00:00Z</published><author><name>Ada Lovelace</name></author>
      <arxiv:doi>10.1000/pub</arxiv:doi><summary>Abs</summary></entry></feed>`;
    const r = parseArxivAtom(xml, "2101.00001")!;
    expect(r.item.title).toBe("A Title Here");
    expect(r.item.number).toBe("arXiv:2101.00001");
    expect(r.item.DOI).toBe("10.48550/arXiv.2101.00001");
    expect(r.item.URL).toBe("https://arxiv.org/abs/2101.00001");
    expect(r.warnings[0]).toMatch(/10\.1000\/pub/);
  });
});

describe("ISBN helpers", () => {
  it("converts and validates", () => {
    expect(isbn10to13("0262033844")).toBe("9780262033848");
    expect(isbn13to10("9780262033848")).toBe("0262033844");
    expect(validIsbnChecksum("978-0-262-03384-8")).toBe(true);
    expect(validIsbnChecksum("9780262033849")).toBe(false);
  });
  it("normalizes editions", () => {
    expect(normalizeEdition("Third Edition")).toBe("3");
    expect(normalizeEdition("2nd ed.")).toBe("2");
    expect(normalizeEdition("1st edition")).toBeUndefined();
    expect(normalizeEdition("Rev. ed.")).toBe("Rev. ed.");
  });
});

describe("PubMed quirks", () => {
  it("fixes journal and title", () => {
    expect(fixPubmedJournal("Methods in molecular biology (Clifton, N.J.)")).toBe("Methods in Molecular Biology");
    expect(fixPubmedTitle("[Translated title in English].")).toBe("Translated title in English");
  });
});

describe("site helpers", () => {
  it("URL utilities", () => {
    expect(cleanUrl("https://e.com/a?utm_source=x&id=3#frag")).toBe("https://e.com/a?id=3");
    expect(cleanUrl("https://www.youtube.com/watch?v=abc&feature=share")).toBe("https://www.youtube.com/watch?v=abc");
    expect(dateFromUrl("https://e.com/2024/03/05/story")).toEqual({ "date-parts": [[2024, 3, 5]] });
    expect(dateFromUrl("https://www.theguardian.com/world/2026/dec/03/x")).toEqual({ "date-parts": [[2026, 12, 3]] });
    expect(titleFromUrl("https://e.com/news/why-cats-purr-12345678")).toBe("Why Cats Purr");
    expect(titleFromUrl("https://www.bbc.com/news/articles/c4g4k5w2pr8o")).toBeUndefined();
    expect(registrableDomain("news.bbc.co.uk")).toBe("bbc.co.uk");
    expect(prettifyDomain("my-cool-site.co.uk")).toBe("My Cool Site");
    expect(youtubeId(new URL("https://youtu.be/dQw4w9WgXcQ?t=3"))).toBe("dQw4w9WgXcQ");
    expect(youtubeId(new URL("https://www.youtube.com/shorts/abcdefghijk"))).toBe("abcdefghijk");
  });
  it("finds identifiers in URLs", () => {
    expect(identifierFromUrl(new URL("https://doi.org/10.1038/nature14539"))).toEqual({ kind: "doi", value: "10.1038/nature14539" });
    expect(identifierFromUrl(new URL("https://arxiv.org/pdf/1706.03762v7"))).toEqual({ kind: "arxiv", value: "1706.03762v7" });
    expect(identifierFromUrl(new URL("https://pubmed.ncbi.nlm.nih.gov/31452104/"))).toEqual({ kind: "pmid", value: "31452104" });
    expect(identifierFromUrl(new URL("https://pmc.ncbi.nlm.nih.gov/articles/PMC6714546/"))).toEqual({ kind: "pmcid", value: "PMC6714546" });
    expect(identifierFromUrl(new URL("https://www.amazon.com/Deep-Learning/dp/0262035618/ref=sr_1_1"))).toEqual({ kind: "isbn", value: "0262035618" });
    expect(identifierFromUrl(new URL("https://www.amazon.com/dp/B08N5WRWNW"))).toBeUndefined();
    expect(identifierFromUrl(new URL("https://www.biorxiv.org/content/10.1101/2020.03.09.20033357v1.full"))).toEqual({ kind: "doi", value: "10.1101/2020.03.09.20033357" });
    expect(doiFromUrl(new URL("https://onlinelibrary.wiley.com/doi/full/10.1002/anie.201915678"))).toBe("10.1002/anie.201915678");
    expect(doiFromUrl(new URL("https://www.tandfonline.com/doi/abs/10.1080/01621459.2017.1285773?journalCode=uasa20"))).toBe("10.1080/01621459.2017.1285773");
    expect(doiFromUrl(new URL("https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0115253"))).toBe("10.1371/journal.pone.0115253");
  });
  it("strips site names from titles", () => {
    expect(stripSiteFromTitle("Big story | The Guardian", ["The Guardian"], "theguardian.com")).toBe("Big story");
    expect(stripSiteFromTitle("BBC News - Big story", ["BBC News"], "bbc.co.uk")).toBe("Big story");
    expect(stripSiteFromTitle("Spider-Man - a hero", [], "example.com")).toBe("Spider-Man - a hero");
  });
});

describe("detect", () => {
  it("classifies inputs", () => {
    expect(detect("10.1038/nature14539").kind).toBe("doi");
    expect(detect("PMID: 31452104").kind).toBe("pmid");
    expect(detect("PMC6714546").kind).toBe("pmcid");
    expect(detect("arXiv:1706.03762").kind).toBe("arxiv");
    expect(detect("978-0-262-03384-8").kind).toBe("isbn");
    expect(detect("https://onlinelibrary.wiley.com/doi/10.1002/x.1").kind).toBe("url");
    expect(detect("www.bbc.com/news").kind).toBe("url");
    expect(detect("deep learning lecun").kind).toBe("search");
  });
});

describe("search ranking", () => {
  const c = (title: string, family: string, year: number, provider = "Crossref", extra: object = {}): Candidate => ({
    item: { type: "article-journal", title, author: [{ family, given: "A" }], issued: { "date-parts": [[year]] }, "container-title": "J", ...extra },
    provider,
  });
  it("favors author/year tokens from the query", () => {
    const r = rankCandidates("smith 2019 deep learning", [c("Deep learning", "Jones", 2016), c("Deep learning", "Smith", 2019), c("Deep learning for cats", "Smith", 2012)]);
    expect(r[0].item.author?.[0].family).toBe("Smith");
    expect(r[0].item.issued).toEqual({ "date-parts": [[2019]] });
  });
  it("prefers exact titles and demotes corrections", () => {
    const r = rankCandidates("attention is all you need", [c("Correction to: Attention is all you need", "X", 2023), c("Attention is all you need in speech separation", "Y", 2021), c("Attention Is All You Need", "Vaswani", 2017)]);
    expect(r[0].item.title).toBe("Attention Is All You Need");
    expect(r[r.length - 1].item.title).toMatch(/^Correction/);
  });
  it("merges near-duplicates across providers", () => {
    const book = (p: string, extra: object) => ({ item: { type: "book" as const, title: "Thinking, Fast and Slow", author: [{ family: "Kahneman", given: "Daniel" }], issued: { "date-parts": [[2011]] }, ...extra }, provider: p });
    const r = rankCandidates("thinking fast and slow", [book("Open Library", { ISBN: "9780374275631" }), book("Google Books", { publisher: "Farrar, Straus and Giroux", "number-of-pages": "499" })]);
    expect(r).toHaveLength(1);
    expect(r[0].provider.split(" + ").sort()).toEqual(["Google Books", "Open Library"]);
    expect(r[0].item.ISBN).toBe("9780374275631");
    expect(r[0].item.publisher).toBeTruthy();
  });
  it("recognizes pasted citations", () => {
    expect(looksLikeCitation("LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444.")).toBe(true);
    expect(looksLikeCitation("deep learning")).toBe(false);
  });
});

describe("finalize", () => {
  it("assigns id, fixes invalid type, drops empties", () => {
    const a = finalize({ type: "nonsense" as never, title: " T ", author: [], URL: "https://e.com" });
    const b = finalize({ type: "book", title: "T" });
    expect(a.id).toBeTruthy();
    expect(a.id).not.toBe(b.id);
    expect(a.type).toBe("webpage");
    expect(a.author).toBeUndefined();
  });
});
