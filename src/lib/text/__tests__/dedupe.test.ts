import { describe, it, expect } from "vitest";
import { titleSimilarity, findDuplicate, normalizeTitleForCompare } from "../dedupe";
import type { CslItem } from "../../types";

const item = (o: Partial<CslItem>): CslItem => ({ id: Math.random().toString(36).slice(2), type: "article-journal", ...o });

describe("normalizeTitleForCompare", () => {
  it("normalizes", () => {
    expect(normalizeTitleForCompare("The Café: A <i>Study</i>!")).toBe("the cafe a study");
    expect(normalizeTitleForCompare("Rock & Roll")).toBe("rock and roll");
    expect(normalizeTitleForCompare("Don’t   Stop")).toBe("dont stop");
    expect(normalizeTitleForCompare("Straße")).toBe("strasse");
  });
});

describe("titleSimilarity", () => {
  it("is 1 for case/punctuation-only differences", () => {
    expect(titleSimilarity("Attention Is All You Need", "attention is all you need.")).toBe(1);
    expect(titleSimilarity("Deep learning", "DEEP LEARNING")).toBe(1);
    expect(titleSimilarity("Naïve Bayes revisited", "Naive Bayes Revisited")).toBe(1);
  });
  it("is high for stopword and small typo differences", () => {
    expect(titleSimilarity("The Structure of Scientific Revolutions", "Structure of Scientific Revolutions")).toBeGreaterThanOrEqual(0.95);
    expect(titleSimilarity("A clinical trial of hydroxychloroquine", "A clinical trail of hydroxychloroquine")).toBeGreaterThanOrEqual(0.92);
    expect(titleSimilarity("Children's behaviour in classrooms", "Childrens behavior in classrooms")).toBeGreaterThanOrEqual(0.92);
    expect(titleSimilarity("Rock & roll history", "Rock and roll history")).toBe(1);
  });
  it("is low for different works", () => {
    expect(titleSimilarity("Deep learning", "Deep reinforcement learning for robotics")).toBeLessThan(0.8);
    expect(titleSimilarity("The effects of caffeine on sleep", "The effects of alcohol on sleep")).toBeLessThan(0.92);
    expect(titleSimilarity("Climate change 2021", "Climate change 2022")).toBeLessThan(0.92);
    expect(titleSimilarity("", "x")).toBe(0);
  });
  it("handles subtitles moderately", () => {
    const s = titleSimilarity("Thinking, fast and slow", "Thinking, fast and slow: a summary");
    expect(s).toBeLessThan(0.92);
    expect(s).toBeGreaterThan(0.5);
  });
});

describe("findDuplicate", () => {
  const smith = [{ family: "Smith", given: "John" }];
  it("matches DOI regardless of format", () => {
    const a = item({ id: "a", DOI: "10.1038/NATURE12373" });
    expect(findDuplicate(item({ DOI: "https://doi.org/10.1038/nature12373" }), [a])).toBe("a");
  });
  it("different DOIs never match even with same title", () => {
    const a = item({ id: "a", DOI: "10.1000/a", title: "Editorial", issued: { "date-parts": [[2020]] } });
    expect(findDuplicate(item({ DOI: "10.1000/b", title: "Editorial", issued: { "date-parts": [[2020]] } }), [a])).toBeUndefined();
  });
  it("matches ISBN-10 vs ISBN-13", () => {
    const a = item({ id: "a", type: "book", ISBN: "978-0-306-40615-7" });
    expect(findDuplicate(item({ type: "book", ISBN: "0306406152" }), [a])).toBe("a");
    expect(findDuplicate(item({ type: "book", ISBN: "9780141439518 0141439513" }), [item({ id: "b", type: "book", ISBN: "0141439513" })])).toBe("b");
  });
  it("chapters sharing a book ISBN are not duplicates", () => {
    const a = item({ id: "a", type: "chapter", ISBN: "9780306406157", title: "Introduction" });
    expect(findDuplicate(item({ type: "chapter", ISBN: "9780306406157", title: "Methods and materials" }), [a])).toBeUndefined();
  });
  it("matches PMID / PMCID / arXiv", () => {
    expect(findDuplicate(item({ PMID: "32015507" }), [item({ id: "p", PMID: "32015507" })])).toBe("p");
    expect(findDuplicate(item({ PMCID: "7092803" }), [item({ id: "q", PMCID: "PMC7092803" })])).toBe("q");
    expect(findDuplicate(item({ URL: "https://arxiv.org/abs/1706.03762v5" }), [item({ id: "r", number: "arXiv:1706.03762" })])).toBe("r");
  });
  it("matches normalized URLs", () => {
    const a = item({ id: "a", type: "webpage", URL: "https://www.nytimes.com/2020/03/11/health/virus.html" });
    expect(findDuplicate(item({ type: "webpage", URL: "http://nytimes.com/2020/03/11/health/virus.html?utm_source=tw#top" }), [a])).toBe("a");
    expect(findDuplicate(item({ type: "webpage", URL: "https://www.nytimes.com/2020/03/12/health/virus.html" }), [a])).toBeUndefined();
  });
  it("matches by title + year + first author", () => {
    const a = item({ id: "a", title: "Attention is all you need", author: [{ family: "Vaswani", given: "Ashish" }], issued: { "date-parts": [[2017]] } });
    const b = item({ title: "Attention Is All You Need.", author: [{ family: "Vaswani", given: "A." }], issued: { "date-parts": [[2017, 6, 12]] } });
    expect(findDuplicate(b, [a])).toBe("a");
    expect(findDuplicate({ ...b, issued: { "date-parts": [[2019]] } }, [a])).toBeUndefined();
    expect(findDuplicate({ ...b, author: [{ family: "Jones" }] }, [a])).toBeUndefined();
  });
  it("tolerates missing author when title is exact and year matches", () => {
    const a = item({ id: "a", title: "World Health Statistics 2020", issued: { "date-parts": [[2020]] } });
    expect(findDuplicate(item({ title: "World health statistics 2020", issued: { "date-parts": [[2020]] }, author: smith }), [a])).toBe("a");
  });
  it("ignores itself", () => {
    const a = item({ id: "a", DOI: "10.1/x" });
    expect(findDuplicate(a, [a])).toBeUndefined();
  });
});
