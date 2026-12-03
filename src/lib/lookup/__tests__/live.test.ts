/**
 * Live network tests against the real providers. Skip with LIVE=0.
 * These assert on stable facts only (titles, first authors, years).
 */
import { describe, expect, it } from "vitest";
import { lookup } from "../index";
import { CSL_TYPES } from "../util";
import type { LookupResponse } from "../../types";

const LIVE = process.env.LIVE !== "0";
const T = 20000;

function valid(r: LookupResponse) {
  expect(r.error, r.error).toBeUndefined();
  expect(r.items.length).toBeGreaterThan(0);
  expect(r.providers?.length).toBe(r.items.length);
  for (const it of r.items) {
    expect(it.id).toBeTruthy();
    expect(CSL_TYPES.has(it.type)).toBe(true);
    expect(it.title).toBeTruthy();
  }
  return r.items[0];
}

describe.skipIf(!LIVE)("live lookups", () => {
  it("DOI 10.1038/nature14539", async () => {
    const it0 = valid(await lookup("10.1038/nature14539"));
    expect(it0.type).toBe("article-journal");
    expect(it0.title).toBe("Deep learning");
    expect(it0.author?.[0].family).toBe("LeCun");
    expect(it0["container-title"]).toBe("Nature");
    expect(it0.volume).toBe("521");
    expect(it0.page).toBe("436-444");
  }, T);

  it("DOI as https://doi.org link", async () => {
    const r = await lookup("https://doi.org/10.1038/nature14539");
    expect(valid(r).DOI).toBe("10.1038/nature14539");
  }, T);

  it("ISBN 9780262033848", async () => {
    const it0 = valid(await lookup("9780262033848"));
    expect(it0.type).toBe("book");
    expect(it0.title).toMatch(/^Introduction to Algorithms/);
    expect(it0.author?.[0].family).toBe("Cormen");
    expect(it0.publisher).toMatch(/MIT Press/);
    expect(it0.issued?.["date-parts"]?.[0][0]).toBe(2009);
  }, T);

  it("ISBN-10 0262033844", async () => {
    expect(valid(await lookup("0-262-03384-4")).ISBN).toBe("9780262033848");
  }, T);

  it("PMID 31452104", async () => {
    const r = await lookup("31452104", "pmid");
    const it0 = valid(r);
    expect(it0.PMID).toBe("31452104");
    expect(it0.title).toMatch(/Molegro Virtual Docker/);
    expect(it0.author?.[0].family).toBe("Bitencourt-Ferreira");
  }, T);

  it("arXiv 1706.03762", async () => {
    const it0 = valid(await lookup("arXiv:1706.03762"));
    expect(it0.type).toBe("article");
    expect(it0.genre).toBe("Preprint");
    expect(it0.title).toBe("Attention Is All You Need");
    expect(it0.author?.[0].family).toBe("Vaswani");
    expect(String(it0.DOI).toLowerCase()).toBe("10.48550/arxiv.1706.03762");
  }, T);

  it("URL: Wikipedia", async () => {
    const it0 = valid(await lookup("https://en.wikipedia.org/wiki/Citation"));
    expect(it0.type).toBe("entry-encyclopedia");
    expect(it0.title).toBe("Citation");
    expect(it0["container-title"]).toBe("Wikipedia");
    expect(it0.accessed).toBeDefined();
    expect(it0.issued).toBeDefined();
  }, T);

  it("URL: BBC News article", async () => {
    const r = await lookup("https://www.bbc.com/news/articles/cx7v2m90p87qo");
    const it0 = valid(r);
    expect(r.providers?.[0]).toBe("Page metadata");
    expect(it0.type).toBe("article-newspaper");
    expect(it0.title).toMatch(/German embassy in Kyiv/);
    expect(it0.issued).toBeDefined();
    expect(it0.author?.length).toBeGreaterThan(0);
    expect(it0["container-title"]).toMatch(/BBC/);
    expect(it0.URL).toMatch(/^https:\/\/www\.bbc\.(com|co\.uk)\/news\//);
    expect(it0.accessed).toBeDefined();
  }, T);

  it("URL: GitHub repo", async () => {
    const r = await lookup("https://github.com/vercel/next.js");
    const it0 = valid(r);
    // The GitHub API may be rate-limited; then the page metadata is used.
    expect(["software", "webpage"]).toContain(it0.type);
    expect(String(it0.title)).toMatch(/next\.js/i);
  }, T);

  it("URL: publisher page with DOI in path", async () => {
    const it0 = valid(await lookup("https://www.tandfonline.com/doi/full/10.1080/01621459.2017.1285773"));
    expect(it0.DOI).toBe("10.1080/01621459.2017.1285773");
    expect(it0.author?.[0].family).toBe("Blei");
  }, T);

  it("URL: YouTube", async () => {
    const it0 = valid(await lookup("https://youtu.be/dQw4w9WgXcQ"));
    expect(it0.type).toBe("motion_picture");
    expect(it0["container-title"]).toBe("YouTube");
    expect(it0.author?.[0].literal).toBe("Rick Astley");
  }, T);

  it("search: attention is all you need", async () => {
    const r = await lookup("attention is all you need");
    const it0 = valid(r);
    expect(r.kind).toBe("search");
    expect(it0.title).toMatch(/^Attention Is All You Need$/i);
    expect(it0.author?.[0].family).toBe("Vaswani");
  }, T);

  it("search: pasted citation", async () => {
    const it0 = valid(await lookup("LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444."));
    expect(it0.DOI).toBe("10.1038/nature14539");
  }, T);

  it("bad inputs never throw", async () => {
    for (const q of ["", "   ", "10.9999/does-not-exist-xyz", "9780000000000", "https://this-domain-does-not-exist-bib.example/x", "x".repeat(2001)]) {
      const r = await lookup(q);
      expect(Array.isArray(r.items)).toBe(true);
    }
  }, 40000);
});
