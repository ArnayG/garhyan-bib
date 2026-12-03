import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { contentText, readPdf } from "../pdf";

const pad = (s: string) => s + " ".repeat(Math.max(0, 2100 - s.length)); // make it look like a page of text
function pdf(streams: string[], extra = ""): Blob {
  const parts: Buffer[] = [Buffer.from(`%PDF-1.5\n${extra}\n`)];
  streams.forEach((s, i) => {
    const z = deflateSync(Buffer.from(s, "latin1"));
    parts.push(Buffer.from(`${i + 1} 0 obj\n<< /Filter /FlateDecode /Length ${z.length} >>\nstream\n`), z, Buffer.from("\nendstream\nendobj\n"));
  });
  parts.push(Buffer.from("%%EOF"));
  return new Blob([Buffer.concat(parts)]);
}

describe("readPdf", () => {
  it("reads text drawn with TJ arrays, joining kerned pieces", () => {
    expect(contentText("BT [(Deep)-250(Lear)20(ning)] TJ ET")).toBe("Deep Learning ");
  });
  it("finds the DOI on the first page, not one from the references", async () => {
    const r = await readPdf(pdf([pad("BT (Journal of Things. https://doi.org/10.1234/own.5678) Tj ET"), pad("BT (References: doi:10.9999/cited.1) Tj ET")]));
    expect(r.doi).toBe("10.1234/own.5678");
  });
  it("ignores DOIs that only appear in the reference list", async () => {
    const r = await readPdf(pdf([pad("BT (Intro text) Tj ET"), pad("BT (More text) Tj ET"), pad("BT (Methods) Tj ET"), pad("BT (References doi:10.9999/cited.1) Tj ET")]));
    expect(r.doi).toBeUndefined();
  });
  it("uses arXiv's margin stamp but not arXiv ids cited in the text", async () => {
    const r = await readPdf(pdf([pad("BT [(see arXiv:1607.06450)] TJ ET"), "BT (arXiv:1706.03762v7  [cs.CL]  2 Aug 2023) Tj ET"]));
    expect(r.arxiv).toBe("1706.03762v7");
  });
  it("prefers XMP metadata", async () => {
    const r = await readPdf(pdf([], "<x:xmpmeta><prism:doi>10.1371/journal.pone.0000308</prism:doi><dc:title><rdf:Alt><rdf:li xml:lang=\"x-default\">A study of things</rdf:li></rdf:Alt></dc:title></x:xmpmeta>"));
    expect(r).toMatchObject({ doi: "10.1371/journal.pone.0000308", title: "A study of things" });
  });
  it("rejects files that aren't PDFs", async () => {
    await expect(readPdf(new Blob(["<html>"]))).rejects.toThrow(/isn't a PDF/);
  });
});
