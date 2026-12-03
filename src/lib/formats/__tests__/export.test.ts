import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { XMLValidator, XMLParser } from "fast-xml-parser";
import { importText } from "../import";
import {
  bibliographyClipboardHtml, bibliographyPlainText, citationKeys, exportBiblatex, exportBibtex,
  exportCslJson, exportDocx, exportHtml, exportRis, exportRtf,
} from "../export";
import type { RenderedBibliography } from "../rendered";
import { htmlToParagraph } from "../rendered";
import { docxParts } from "../docx";
import { rtfEscape } from "../rtf";
import type { CslItem } from "../../types";
import * as fixtures from "./fixtures";

const noId = (items: CslItem[]) => items.map((i) => { const rest: Record<string, unknown> = { ...i }; delete rest.id; return rest; });

const SAMPLE_BIB = `@article{muller_dna_2020,
  title = {The {DNA} of {\\"O}sterreich: A study of \\textit{Homo sapiens} \\& more},
  author = {M{\\"u}ller, J{\\"o}rg and van der Berg, Anna and {World Health Organization} and King, Jr, Martin},
  journal = {Journal of Things},
  year = {2020}, month = mar,
  volume = {12}, number = {3}, pages = {1--10},
  doi = {10.1000/xyz_123}, url = {https://example.com/a_b?x=1&y=2%20z},
  urldate = {2022-01-02},
}
@inproceedings{vaswani2017attention,
  title={Attention is all you need},
  author={Vaswani, Ashish and Kaiser, {\\L}ukasz},
  booktitle={Advances in Neural Information Processing Systems},
  volume={30}, year={2017}, publisher = {Curran}, address = {Long Beach, CA}
}
@book{book1, title = {Café Society in Paris}, author = {Doe, Jane}, publisher = {Penguin}, address = {London}, year = 1999, edition = {2}, isbn = {9780306406157}}
@phdthesis{t1, title = {A thesis}, author = {Smith, John}, school = {MIT}, year = 2010}
@techreport{r1, title = {Tech report}, author = {Org, Some}, institution = {NASA}, number = {TR-12}, year = 2001}
@online{w1, title = {Web page}, author = {Lee, K}, date = {2021-04-05}, urldate = {2022-02-03}, url = {https://example.org}, organization = {Example Org}}
@incollection{c1, title = {A chapter}, author = {A, B}, editor = {E, D}, booktitle = {The Book}, pages = {5--9}, publisher = {P}, year = 2003}
@misc{arx, title = {Preprint}, author = {R, R}, eprint = {2101.00001}, archiveprefix = {arXiv}, year = 2021}`;

const semantic = (items: CslItem[]) =>
  noId(items).map((i) => { delete i["citation-key"]; return i; });

describe("BibTeX export", () => {
  it("round-trips BibTeX → CSL → BibTeX → CSL", async () => {
    const first = await importText(SAMPLE_BIB);
    expect(first.errors).toEqual([]);
    const bib = exportBibtex(first.items);
    const second = await importText(bib);
    expect(second.errors).toEqual([]);
    expect(semantic(second.items)).toEqual(semantic(first.items));
  });

  it("round-trips through BibLaTeX", async () => {
    const first = await importText(SAMPLE_BIB);
    const out = exportBiblatex(first.items);
    expect(out).toContain("journaltitle");
    expect(out).toMatch(/date\s+= \{2020-03\}/);
    expect(out).toContain("urldate");
    expect(out).toContain("Müller"); // UTF-8 kept for biber
    expect(out).toMatch(/@online\{w1/);
    expect(out).toMatch(/@thesis\{t1/);
    const second = await importText(out);
    expect(second.errors).toEqual([]);
    expect(semantic(second.items)).toEqual(semantic(first.items));
  });

  it("encodes LaTeX specials and accents, protects acronyms, keeps URLs verbatim", async () => {
    const { items } = await importText(SAMPLE_BIB);
    const out = exportBibtex(items);
    expect(out).toContain("@article{muller_dna_2020,");
    expect(out).toContain(`title   = {The {DNA} of {{\\"O}sterreich}: A study of \\textit{{Homo} sapiens} \\& more}`);
    expect(out).toContain(`author  = {M{\\"u}ller, J{\\"o}rg and van der Berg, Anna and {World Health Organization} and King, Jr, Martin}`);
    expect(out).toContain("url     = {https://example.com/a_b?x=1&y=2%20z}");
    expect(out).toContain("doi     = {10.1000/xyz_123}");
    expect(out).toContain("month   = mar");
    expect(out).toContain("pages   = {1--10}");
    expect(out).toContain("{\\L}ukasz");
    expect(out).toContain("@phdthesis{t1");
    expect(out).toContain("@techreport{r1");
    expect(out).toContain("school");
    expect(out).toContain("Caf{\\'e} Society");
  });

  it("protects proper nouns in sentence-case titles but not in title-case ones", () => {
    const base = { id: "1", type: "article-journal" as const, issued: { "date-parts": [[2020]] } };
    const s = exportBibtex([{ ...base, title: "Climate change in Europe and the iPhone era" }]);
    expect(s).toContain("{Climate change in {Europe} and the {iPhone} era}");
    const t = exportBibtex([{ ...base, title: "Climate Change in Europe and the iPhone Era" }]);
    expect(t).toContain("{Climate Change in Europe and the {iPhone} Era}");
  });

  it("generates and de-duplicates citation keys", () => {
    const mk = (title: string, family = "Müller"): CslItem => ({
      id: title, type: "book", title, author: [{ family, given: "J" }], issued: { "date-parts": [[2020]] },
    });
    const keys = citationKeys([mk("The Deep Learning"), mk("Deep thoughts"), mk("Deep end"), mk("On Anything", "van Gogh"), { id: "x", type: "webpage", title: "A page" }]);
    expect(keys).toEqual(["muller2020deep", "muller2020deepa", "muller2020deepb", "gogh2020anything", "anonndpage"]);
    const withOrg = citationKeys([{ id: "o", type: "report", title: "Global report", author: [{ literal: "World Health Organization" }], issued: { "date-parts": [[2019]] } }]);
    expect(withOrg).toEqual(["world2019global"]);
  });
});

describe("round-trips of every fixture", () => {
  for (const [name, text] of Object.entries(fixtures)) {
    it(`${name} → BibTeX / BibLaTeX / RIS / CSL-JSON keeps the data`, async () => {
      const first = await importText(text);
      expect(first.items.length).toBeGreaterThan(0);
      for (const [fmt, out] of [["bibtex", exportBibtex(first.items)], ["biblatex", exportBiblatex(first.items)], ["csl", exportCslJson(first.items)]] as const) {
        const again = await importText(out);
        expect(again.errors, fmt).toEqual([]);
        const pick = (i: CslItem) => ({ type: i.type, title: i.title, author: i.author, issued: i.issued, DOI: i.DOI, "container-title": i["container-title"], page: i.page, volume: i.volume });
        expect(again.items.map(pick), fmt).toEqual(first.items.map(pick));
      }
      const ris = await importText(exportRis(first.items));
      expect(ris.items.map((i) => [i.title, i.author, i.issued, i.DOI])).toEqual(first.items.map((i) => [i.title, i.author, i.issued, i.DOI]));
    });
  }
});

describe("RIS export", () => {
  it("round-trips RIS", async () => {
    const { items } = await importText(SAMPLE_BIB);
    const ris = exportRis(items);
    expect(ris).toMatch(/^TY {2}- JOUR\r\n/);
    expect(ris).toContain("AU  - Müller, Jörg");
    expect(ris).toContain("AU  - van der Berg, Anna");
    expect(ris).toContain("AU  - King, Martin, Jr");
    expect(ris).toContain("DA  - 2020/03//");
    expect(ris).toContain("SP  - 1\r\nEP  - 10");
    expect(ris).toContain("TI  - The DNA of Österreich: A study of Homo sapiens & more");
    const back = await importText(ris);
    expect(back.errors).toEqual([]);
    expect(back.items).toHaveLength(items.length);
    const a = back.items[0];
    expect(a.author).toEqual(items[0].author);
    expect(a.issued).toEqual(items[0].issued);
    expect(a.DOI).toBe(items[0].DOI);
    expect(a.page).toBe("1-10");
    expect(back.items[1].type).toBe("paper-conference");
    expect(back.items[6].editor).toEqual(items[6].editor);
  });
});

describe("CSL-JSON export", () => {
  it("strips internal fields and round-trips", async () => {
    const { items } = await importText(SAMPLE_BIB);
    const json = exportCslJson([{ ...items[0], _graph: [1], empty: "" } as CslItem]);
    expect(json).not.toContain("_graph");
    expect(json).not.toContain('"empty"');
    expect(json).toContain('\n  {\n    "id"');
    const back = await importText(json);
    expect(semantic(back.items)).toEqual(semantic([items[0]]).map((x) => ({ ...x, ...(items[0]["citation-key"] ? {} : {}) })));
  });
});

// ---------------------------------------------------------------------------

const APA: RenderedBibliography = {
  title: "References",
  format: { hangingIndent: true, lineSpacing: 2, entrySpacing: 0 },
  entries: [
    {
      id: "a",
      html: '<div class="csl-entry">Müller, J., &amp; van der Berg, A. (2020). The DNA of Österreich &lt;3. <i>Journal of Things</i>, <i>12</i>(3), 1–10. https://doi.org/10.1000/xyz_123</div>',
      text: "Müller, J., & van der Berg, A. (2020). The DNA of Österreich <3. Journal of Things, 12(3), 1–10. https://doi.org/10.1000/xyz_123",
    },
    {
      id: "b",
      html: '<div class="csl-entry">Doe, J. (1999). <span style="font-style:italic;">Café “society” – <span style="font-style:normal;">Paris</span></span> (2nd ed.). Penguin. <a href="https://example.org/x?a=1&amp;b=2">https://example.org/x?a=1&amp;b=2</a></div>',
      text: "Doe, J. (1999). Café “society” – Paris (2nd ed.). Penguin. https://example.org/x?a=1&b=2",
    },
  ],
};

const MLA: RenderedBibliography = {
  ...APA,
  title: "Works Cited",
  entries: [{ id: "m", html: '<div class="csl-entry">Smith, John. <i>A Book</i>. Penguin, 2001.</div>', text: "Smith, John. A Book. Penguin, 2001." }],
};

const IEEE: RenderedBibliography = {
  title: "References",
  format: { hangingIndent: false, lineSpacing: 1, entrySpacing: 0, secondFieldAlign: "flush" },
  entries: [
    {
      id: "i1",
      html: '<div class="csl-entry">\n  <div class="csl-left-margin">[1]</div><div class="csl-right-inline">J. Müller, “The DNA,” <i>J. Things</i>, vol. 12, no. 3, pp. 1–10, Mar. 2020, doi: <a href="https://doi.org/10.1000/x">10.1000/x</a>.</div>\n</div>',
      text: "[1] J. Müller, “The DNA,” J. Things, vol. 12, no. 3, pp. 1–10, Mar. 2020, doi: 10.1000/x.",
    },
    {
      id: "i2",
      html: '<div class="csl-entry"><div class="csl-left-margin">[2]</div><div class="csl-right-inline">H<sub>2</sub>O and E = mc<sup>2</sup>, <span style="font-variant:small-caps;">Nasa</span> <b>bold</b></div></div>',
      text: "[2] H2O and E = mc2, Nasa bold",
    },
  ],
};

describe("citeproc HTML → runs", () => {
  it("handles italics, nested normal, entities, links", () => {
    const p = htmlToParagraph(APA.entries[1].html);
    expect(p.label).toBeUndefined();
    const italic = p.body.filter((r) => r.italic).map((r) => r.text).join("");
    expect(italic).toBe("Café “society” – ");
    expect(p.body.find((r) => r.text === "Paris")?.italic).toBeFalsy();
    const link = p.body.find((r) => r.href);
    expect(link).toEqual({ text: "https://example.org/x?a=1&b=2", href: "https://example.org/x?a=1&b=2" });
  });
  it("auto-links bare URLs and decodes entities", () => {
    const p = htmlToParagraph(APA.entries[0].html);
    expect(p.body.map((r) => r.text).join("")).toBe(APA.entries[0].text);
    expect(p.body[p.body.length - 1]).toEqual({ text: "https://doi.org/10.1000/xyz_123", href: "https://doi.org/10.1000/xyz_123" });
    const mla = htmlToParagraph("See https://example.com/page.");
    expect(mla.body).toEqual([{ text: "See " }, { text: "https://example.com/page", href: "https://example.com/page" }, { text: "." }]);
  });
  it("splits numbered entries and keeps small caps / sup / sub / bold", () => {
    const p = htmlToParagraph(IEEE.entries[1].html);
    expect(p.label).toEqual([{ text: "[2]" }]);
    expect(p.body).toEqual([
      { text: "H" }, { text: "2", sub: true }, { text: "O and E = mc" }, { text: "2", sup: true }, { text: ", " },
      { text: "Nasa", smallCaps: true }, { text: " " }, { text: "bold", bold: true },
    ]);
    const p1 = htmlToParagraph(IEEE.entries[0].html);
    expect(p1.label).toEqual([{ text: "[1]" }]);
    expect(p1.body[0].text.startsWith("J. Müller")).toBe(true);
  });
});

function checkXml(name: string, xml: string) {
  const res = XMLValidator.validate(xml);
  if (res !== true) throw new Error(`${name}: ${JSON.stringify(res)}`);
}

describe("DOCX export", () => {
  it("produces a valid zip with well-formed parts", async () => {
    const blob = await exportDocx(APA);
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([
      "[Content_Types].xml", "_rels/.rels", "docProps/app.xml", "docProps/core.xml", "word/_rels/document.xml.rels",
      "word/document.xml", "word/fontTable.xml", "word/settings.xml", "word/styles.xml",
    ]);
    for (const [name, data] of Object.entries(files)) checkXml(name, strFromU8(data));
    const doc = strFromU8(files["word/document.xml"]);
    // APA: bold centered title, double spacing, hanging indent 0.5in
    expect(doc).toMatch(/<w:jc w:val="center"\/><w:rPr><w:b\/>/);
    expect(doc).toContain('<w:t xml:space="preserve">References</w:t>');
    expect(doc).toContain('w:line="480" w:lineRule="auto"');
    expect(doc).toContain('<w:ind w:left="720" w:hanging="720"/>');
    expect(doc).toContain("<w:i/><w:iCs/></w:rPr><w:t xml:space=\"preserve\">Journal of Things</w:t>");
    expect(doc).toContain("Österreich &lt;3.");
    // hyperlinks with relationships
    const rels = strFromU8(files["word/_rels/document.xml.rels"]);
    expect(rels).toContain('Target="https://example.org/x?a=1&amp;b=2" TargetMode="External"');
    const ids = Array.from(doc.matchAll(/<w:hyperlink r:id="(rId\d+)"/g), (m) => m[1]);
    expect(ids.length).toBe(2);
    for (const id of ids) expect(rels).toContain(`Id="${id}"`);
    const styles = strFromU8(files["word/styles.xml"]);
    expect(styles).toContain('w:ascii="Times New Roman"');
    expect(styles).toContain('<w:sz w:val="24"/>');
    const ct = strFromU8(files["[Content_Types].xml"]);
    for (const part of Object.keys(files).filter((f) => f.endsWith(".xml") && f !== "[Content_Types].xml")) {
      expect(ct).toContain(`PartName="/${part}"`);
    }
  });

  it("MLA title is centered and not bold", () => {
    const doc = docxParts(MLA)["word/document.xml"];
    expect(doc).toMatch(/<w:jc w:val="center"\/><\/w:pPr><w:r><w:t xml:space="preserve">Works Cited<\/w:t>/);
  });

  it("numeric styles use number + tab with a left tab stop", () => {
    const parts = docxParts(IEEE);
    const doc = parts["word/document.xml"];
    checkXml("document", doc);
    expect(doc).toContain('<w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs>');
    expect(doc).toContain('<w:t xml:space="preserve">[1]</w:t></w:r><w:r><w:tab/></w:r>');
    expect(doc).toContain('w:line="240"');
    expect(doc).toContain("<w:smallCaps/>");
    expect(doc).toContain('<w:vertAlign w:val="superscript"/>');
    expect(doc).toContain('<w:vertAlign w:val="subscript"/>');
    // parse as XML to make sure structure is sane
    const parsed = new XMLParser({ ignoreAttributes: false }).parse(doc);
    expect(parsed["w:document"]["w:body"]["w:p"]).toHaveLength(3);
  });

  it("strips characters that are illegal in XML", () => {
    const doc = docxParts({ ...MLA, entries: [{ id: "x", html: "Bad\u0001char \uD800 ok", text: "" }] })["word/document.xml"];
    checkXml("document", doc);
    expect(doc).toContain("Badchar  ok");
  });
});

describe("RTF export", () => {
  it("escapes unicode, braces and backslashes", () => {
    expect(rtfEscape("Müller – “quoted”")).toBe("M\\u252?ller \\u8211? \\u8220?quoted\\u8221?");
    expect(rtfEscape("{a}\\b")).toBe("\\{a\\}\\\\b");
    expect(rtfEscape("😀")).toBe("\\u-10179?\\u-8704?");
  });
  it("formats APA with hanging indent and double spacing", () => {
    const rtf = exportRtf(APA);
    expect(rtf.startsWith("{\\rtf1\\ansi")).toBe(true);
    expect(rtf.trim().endsWith("}")).toBe(true);
    expect(rtf).toContain("\\fi-720\\li720");
    expect(rtf).toContain("\\sl480\\slmult1");
    expect(rtf).toContain("\\qc");
    expect(rtf).toContain("{\\b References}");
    expect(rtf).toContain("{\\i Journal of Things}");
    expect(rtf).toContain('{\\field{\\*\\fldinst{HYPERLINK "https://doi.org/10.1000/xyz_123"}}');
    // braces balanced
    let depth = 0;
    for (let i = 0; i < rtf.length; i++) {
      if (rtf[i] === "\\") { i++; continue; }
      if (rtf[i] === "{") depth++;
      if (rtf[i] === "}") depth--;
      expect(depth).toBeGreaterThanOrEqual(0);
    }
    expect(depth).toBe(0);
    expect(/[^\x00-\x7f]/.test(rtf)).toBe(false);
  });
  it("numeric styles: tab after number", () => {
    const rtf = exportRtf(IEEE);
    expect(rtf).toContain("\\tx720");
    expect(rtf).toContain("[1]\\tab ");
    expect(rtf).toContain("{\\scaps Nasa}");
    expect(rtf).toContain("{\\super 2}");
  });
});

describe("HTML / clipboard / text", () => {
  it("standalone HTML", () => {
    const html = exportHtml(APA);
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain("<h1>References</h1>");
    expect(html).toContain("text-indent: -0.5in");
    expect(html).toContain("line-height: 2");
    expect(html).toContain("<i>Journal of Things</i>");
    expect(html).toContain("Österreich &lt;3.");
    expect(html).toContain('<a href="https://example.org/x?a=1&amp;b=2">');
  });
  it("clipboard HTML uses inline styles only", () => {
    const html = bibliographyClipboardHtml(APA);
    expect(html).not.toMatch(/class=/);
    expect(html).toContain("margin-left:0.5in;text-indent:-0.5in;");
    expect(html).toContain("line-height:200%");
    expect(html).toContain("font-size:12pt");
    expect(html).toContain("<i>Journal of Things</i>");
    expect(html).not.toContain("References");
    expect(bibliographyClipboardHtml(APA, { includeTitle: true })).toContain("<b>References</b>");
    expect(bibliographyClipboardHtml(IEEE)).toContain('[1]<span style="mso-tab-count:1">');
  });
  it("plain text", () => {
    expect(bibliographyPlainText(APA)).toBe(APA.entries.map((e) => e.text).join("\n"));
    expect(bibliographyPlainText(IEEE).split("\n")[0]).toBe(IEEE.entries[0].text);
    expect(bibliographyPlainText(MLA, { includeTitle: true })).toBe("Works Cited\n\nSmith, John. A Book. Penguin, 2001.");
  });
});
