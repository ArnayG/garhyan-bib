import { describe, expect, it } from "vitest";
import { extractPage, pdfMetadata, splitAuthorString } from "../url";
import { parseHtml, decodeEntities } from "../html";

const NEWS = `<!doctype html><html lang="en-GB"><head>
<meta charset="utf-8">
<title>Scientists discover new species of frog in Andes | World news | The Daily Planet</title>
<meta property="og:title" content="Scientists discover new species of frog in Andes">
<meta property="og:site_name" content="The Daily Planet">
<meta property="og:type" content="article">
<meta property="article:published_time" content="2024-03-05T23:30:00-05:00">
<meta property="article:author" content="https://www.facebook.com/someone">
<meta property="article:section" content="World news">
<link rel="canonical" href="https://www.dailyplanet.example/world/2024/mar/05/frog-species?utm_source=x">
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"WebSite","@id":"https://www.dailyplanet.example/#website","name":"The Daily Planet"},
 {"@type":"Organization","@id":"https://www.dailyplanet.example/#org","name":"Daily Planet Media Ltd"},
 {"@type":"WebPage","@id":"https://www.dailyplanet.example/world/2024/mar/05/frog-species","name":"Scientists discover new species of frog in Andes | The Daily Planet"},
 {"@type":"NewsArticle","headline":"Scientists discover new species of frog in Andes",
  "mainEntityOfPage":{"@id":"https://www.dailyplanet.example/world/2024/mar/05/frog-species"},
  "datePublished":"2024-03-05T23:30:00-05:00","dateModified":"2024-03-07T10:00:00Z",
  "author":[{"@type":"Person","name":"Lois Lane"},{"@type":"Person","name":"Clark Kent"}],
  "publisher":{"@id":"https://www.dailyplanet.example/#org"}},
 {"@type":"VideoObject","name":"Embedded clip","uploadDate":"2020-01-01"}
]}
</script>
</head><body><article><header><h1>Scientists discover new species of frog in Andes</h1>
<p class="byline">By Lois Lane and Clark Kent</p><time datetime="2024-03-05">March 5</time></header>
<p>Text with a reference <a href="https://doi.org/10.1000/xyz123">doi</a></p></article></body></html>`;

const JOURNAL = `<html><head><title>Deep learning | Nature</title>
<meta name="citation_title" content="Deep learning">
<meta name="citation_author" content="LeCun, Yann">
<meta name="citation_author" content="Bengio, Yoshua">
<meta name="citation_author" content="Hinton, Geoffrey">
<meta name="citation_journal_title" content="Nature">
<meta name="citation_journal_abbrev" content="Nature">
<meta name="citation_publisher" content="Nature Publishing Group">
<meta name="citation_publication_date" content="2015/05/28">
<meta name="citation_volume" content="521">
<meta name="citation_issue" content="7553">
<meta name="citation_firstpage" content="436">
<meta name="citation_lastpage" content="444">
<meta name="citation_doi" content="doi:10.1038/nature14539">
<meta name="citation_issn" content="1476-4687">
<meta name="citation_language" content="en">
<meta name="dc.title" content="Deep learning">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Nature">
</head><body><a href="https://doi.org/10.1000/ref1">ref</a><a href="https://doi.org/10.1000/ref2">ref</a></body></html>`;

const BLOG = `<html><head>
<title>Why I switched to Vim – Jane's Notes</title>
<meta property="og:title" content="Why I switched to Vim">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Jane's Notes">
<meta property="og:url" content="https://janesnotes.example/2023/11/why-vim/">
<meta name="twitter:label1" content="Written by"><meta name="twitter:data1" content="Jane Q. Doe">
<meta name="twitter:label2" content="Est. reading time"><meta name="twitter:data2" content="4 minutes">
</head><body><h1>Why I switched to Vim</h1></body></html>`;

const YOUTUBE = `<html><head><title>Rick Astley - Never Gonna Give You Up (Official Video) - YouTube</title>
<meta name="title" content="Rick Astley - Never Gonna Give You Up (Official Video)">
<meta property="og:site_name" content="YouTube">
<meta property="og:title" content="Rick Astley - Never Gonna Give You Up (Official Video)">
<meta property="og:type" content="video.other">
<link rel="canonical" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">
</head><body><div itemscope itemtype="http://schema.org/VideoObject">
<span itemprop="author" itemscope itemtype="http://schema.org/Person"><link itemprop="url" href="http://www.youtube.com/@RickAstleyYT"><link itemprop="name" content="Rick Astley"></span>
<meta itemprop="datePublished" content="2009-10-24T23:57:33-07:00">
<meta itemprop="uploadDate" content="2009-10-24T23:57:33-07:00">
</div></body></html>`;

const BOOK = `<html><head><title>The Hobbit by J.R.R. Tolkien | Goodreads</title>
<meta property="og:type" content="books.book"><meta property="books:isbn" content="9780547928227">
<meta property="og:title" content="The Hobbit">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Book","name":"The Hobbit","author":[{"@type":"Person","name":"J.R.R. Tolkien"}],"isbn":"9780547928227","numberOfPages":300}</script>
</head><body></body></html>`;

describe("extractPage", () => {
  it("news article with JSON-LD @graph", () => {
    const ex = extractPage(NEWS, "https://www.dailyplanet.example/world/2024/mar/05/frog-species");
    expect(ex.item.type).toBe("article-newspaper");
    expect(ex.item.title).toBe("Scientists discover new species of frog in Andes");
    expect(ex.item.author).toEqual([{ given: "Lois", family: "Lane" }, { given: "Clark", family: "Kent" }].map((n) => expect.objectContaining(n)));
    // Calendar date as written, not shifted to UTC.
    expect(ex.item.issued).toEqual({ "date-parts": [[2024, 3, 5]] });
    expect(ex.item["container-title"]).toBe("The Daily Planet");
    expect(ex.item.URL).toBe("https://www.dailyplanet.example/world/2024/mar/05/frog-species");
    expect(ex.item.language).toBe("en-GB");
    expect(ex.item.section).toBe("World news");
    expect(ex.item.accessed).toBeDefined();
    expect(ex.metaDoi).toBeUndefined();
    expect(ex.bodyDoi).toBe("10.1000/xyz123"); // must be verified by title before use
  });

  it("journal page with citation_* tags", () => {
    const ex = extractPage(JOURNAL, "https://www.nature.com/articles/nature14539");
    expect(ex.item.type).toBe("article-journal");
    expect(ex.item.title).toBe("Deep learning");
    expect(ex.item.author?.map((a) => a.family)).toEqual(["LeCun", "Bengio", "Hinton"]);
    expect(ex.item.author?.[0].given).toBe("Yann");
    expect(ex.item["container-title"]).toBe("Nature");
    expect(ex.item.volume).toBe("521");
    expect(ex.item.issue).toBe("7553");
    expect(ex.item.page).toBe("436-444");
    expect(ex.item.issued).toEqual({ "date-parts": [[2015, 5, 28]] });
    expect(ex.metaDoi).toBe("10.1038/nature14539");
    expect(ex.bodyDoi).toBeUndefined();
    expect(ex.item.accessed).toBeUndefined();
  });

  it("blog with only OpenGraph + Twitter tags", () => {
    const ex = extractPage(BLOG, "https://janesnotes.example/2023/11/why-vim/?utm_campaign=rss");
    expect(ex.item.title).toBe("Why I switched to Vim");
    expect(ex.item.author?.[0]).toEqual(expect.objectContaining({ family: "Doe" }));
    expect(ex.item["container-title"]).toBe("Jane's Notes");
    expect(ex.item.issued).toEqual({ "date-parts": [[2023, 11]] }); // from the URL path
    expect(ex.item.URL).toBe("https://janesnotes.example/2023/11/why-vim/");
    expect(["webpage", "post-weblog"]).toContain(ex.item.type);
  });

  it("YouTube watch page microdata", () => {
    const ex = extractPage(YOUTUBE, "https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share");
    expect(ex.item.type).toBe("motion_picture");
    expect(ex.item.title).toBe("Rick Astley - Never Gonna Give You Up (Official Video)");
    expect(ex.item["container-title"]).toBe("YouTube");
    expect(ex.item.medium).toBe("Video");
    expect(ex.item.issued).toEqual({ "date-parts": [[2009, 10, 24]] });
    expect(ex.item.author?.[0]).toEqual(expect.objectContaining({ family: "Astley" }));
    expect(ex.item.URL).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });

  it("book page exposes an ISBN", () => {
    const ex = extractPage(BOOK, "https://www.goodreads.com/book/show/5907.The_Hobbit");
    expect(ex.item.type).toBe("book");
    expect(ex.isbn).toBe("9780547928227");
  });

  it("bare page falls back to <title> minus site suffix and the domain", () => {
    const ex = extractPage("<html><head><title>Contact us - Acme Widgets</title></head></html>", "https://acme-widgets.example/contact");
    expect(ex.item.type).toBe("webpage");
    expect(ex.item.title).toBe("Contact us");
    expect(ex.item["container-title"]).toBe("Acme Widgets");
    expect(ex.rich).toBe(false);
  });

  it("survives malformed JSON-LD and odd markup", () => {
    const html = `<html><head><script type="application/ld+json">{"@type":"Article", "headline":"Broken,
      newline", }</script><meta content="Real title" property=og:title></head></html>`;
    const ex = extractPage(html, "https://x.example/a");
    expect(ex.item.title).toBeTruthy();
  });
});

describe("html helpers", () => {
  it("decodes entities", () => {
    expect(decodeEntities("Tom &amp; Jerry &#8211; &#x2014; &rsquo;s&nbsp;x")).toBe("Tom & Jerry – — ’s x");
  });
  it("collects meta, links and doi links", () => {
    const h = parseHtml(`<meta name="DC.Title" content="A"><link rel="canonical" href="/p"><a href="https://dx.doi.org/10.5555/ABC.1">x</a>`, "https://e.example/q");
    expect(h.meta["dc.title"]).toEqual(["A"]);
    expect(h.canonical).toBe("https://e.example/p");
    expect(h.doiLinks).toEqual(["10.5555/abc.1"]);
  });
  it("splits bylines", () => {
    expect(splitAuthorString("By Jane Doe and John Smith | Reuters")).toEqual(["Jane Doe", "John Smith"]);
    expect(splitAuthorString("Smith, John")).toEqual(["Smith, John"]);
    expect(splitAuthorString("https://facebook.com/x")).toEqual([]);
  });
});

describe("pdfMetadata", () => {
  it("reads the Info dictionary", () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Title (A Study of \\(Things\\)) /Author (Jane Doe) /CreationDate (D:20190314120000Z) >>\nendobj\n", "latin1");
    const m = pdfMetadata(pdf);
    expect(m.title).toBe("A Study of (Things)");
    expect(m.author).toEqual(["Jane Doe"]);
    expect(m.date).toBe("2019-03-14");
  });
  it("reads UTF-16 hex strings and ignores junk titles", () => {
    const hex = Buffer.from("﻿Réport", "utf16le").swap16().toString("hex");
    expect(pdfMetadata(Buffer.from(`%PDF-1.7 << /Title <${hex}> >>`, "latin1")).title).toBe("Réport");
    expect(pdfMetadata(Buffer.from("%PDF-1.7 << /Title (Microsoft Word - draft3.docx) >>", "latin1")).title).toBeUndefined();
  });
});
