import { describe, expect, it } from "vitest";
import { CiteEngine } from "../engine";
import { nodeLoader } from "./nodeLoader";
import { CASES, type GoldenCase } from "./guidelineCases";

/** citeproc HTML → comparable string with *italics*. */
function canon(html: string, dashInsensitive = false): string {
  let s = html
    .replace(/<\/div>\s*<div class="csl-right-inline">/g, " ")
    .replace(/<\/?(i|em)>/g, "*")
    .replace(/<[^>]+>/g, "")
    .replace(/&#38;|&amp;/g, "&")
    .replace(/&#60;|&lt;/g, "<")
    .replace(/&#62;|&gt;/g, ">")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(+n))
    .replace(/ /g, " ")
    .replace(/\*\s*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (dashInsensitive) s = s.replace(/–/g, "-");
  return s;
}

function expected(s: string, c: GoldenCase): string {
  return canon(s.replace(/<sup>|<\/sup>/g, "^"), c.dashInsensitive);
}

const engines = new Map<string, Promise<CiteEngine>>();
const engineFor = (style: string) => {
  let e = engines.get(style);
  if (!e) engines.set(style, (e = CiteEngine.create(style, undefined, { loader: nodeLoader })));
  return e;
};

describe.each([...new Set(CASES.map((c) => c.style))])("%s", (style) => {
  for (const c of CASES.filter((x) => x.style === style)) {
    describe(c.name, () => {
      if (c.bib) it("bibliography entry", async () => {
        const e = await engineFor(style);
        e.setItems([c.item]);
        const b = e.bibliography();
        expect(b.errors).toEqual([]);
        const got = canon(b.entries[0].html, c.dashInsensitive);
        if (c.knownDeviation) {
          expect(got).not.toBe(expected(c.bib!, c));
          expect(got).toBe(expected(c.knownDeviation.bib, c));
        } else expect(got).toBe(expected(c.bib!, c));
      });
      if (c.cite) it("parenthetical citation", async () => {
        const e = await engineFor(style);
        e.setItems([c.item]);
        const r = e.citation([{ id: c.item.id, locator: c.locator }]);
        expect(canon(r.html.replace(/<sup>|<\/sup>/g, "^"))).toBe(expected(c.cite!, c));
      });
      if (c.narrative) it("narrative citation", async () => {
        const e = await engineFor(style);
        e.setItems([c.item]);
        expect(canon(e.citation([{ id: c.item.id, locator: c.locator }], "narrative").html)).toBe(expected(c.narrative!, c));
      });
      if (c.note) it("first note", async () => {
        const e = await engineFor(style);
        e.setItems([c.item]);
        expect(canon(e.citation([{ id: c.item.id, locator: c.locator }], "note").html)).toBe(expected(c.note!, c));
      });
      if (c.short) it("subsequent (short) note", async () => {
        const e = await engineFor(style);
        e.setItems([c.item]);
        expect(canon(e.noteCitation(c.item.id, { subsequent: true, locator: c.locator }).html)).toBe(expected(c.short!, c));
      });
    });
  }
});

describe("APA multi-source citations (journal-article page)", () => {
  const ids = ["grady", "pope", "rybaczewska"];
  const items = [
    CASES.find((c) => c.item.id === "grady")!.item,
    CASES.find((c) => c.item.id === "pope")!.item,
    { id: "rybaczewska", type: "article-journal" as const, title: "Ageing consumers and e-commerce activities", author: [{ family: "Rybaczewska", given: "Magdalena" }, { family: "Sparks", given: "Leigh" }], "container-title": "Ageing and Society", volume: 42, issue: 8, page: "1879-1898", issued: { "date-parts": [[2022]] }, DOI: "10.1017/S0144686X20001932" },
  ];
  it("parenthetical", async () => {
    const e = await engineFor("apa");
    e.setItems(items);
    expect(canon(e.citation(ids.map((id) => ({ id }))).html)).toBe("(Grady et al., 2019; Pope & Wall, 2025; Rybaczewska & Sparks, 2022)");
  });
  it("narrative", async () => {
    const e = await engineFor("apa");
    e.setItems(items);
    expect(canon(e.citation(ids.map((id) => ({ id })), "narrative").html)).toBe("Grady et al. (2019), Pope and Wall (2025), and Rybaczewska and Sparks (2022)");
  });
  it("reference list is alphabetical and titled References", async () => {
    const e = await engineFor("apa");
    e.setItems([items[2], items[0], items[1]]);
    const b = e.bibliography();
    expect(b.title).toBe("References");
    expect(b.entries.map((x) => x.id)).toEqual(["grady", "pope", "rybaczewska"]);
    expect(b.format.hangingIndent).toBe(true);
    expect(b.entries[2].text).toBe("Rybaczewska, M., & Sparks, L. (2022). Ageing consumers and e-commerce activities. Ageing and Society, 42(8), 1879–1898. https://doi.org/10.1017/S0144686X20001932");
  });
});
