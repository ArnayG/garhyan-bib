/**
 * Hand-built Word .docx (WordprocessingML) for a rendered bibliography.
 * Minimal but complete package: [Content_Types].xml, _rels/.rels, word/document.xml,
 * word/styles.xml, word/settings.xml, word/fontTable.xml, word/_rels/document.xml.rels,
 * docProps/core.xml, docProps/app.xml. Opens in Word, Google Docs, Pages and LibreOffice.
 */
import type { RenderedBibliography, Run } from "./rendered";
import { entryParagraphs, isNumeric, paragraphRuns, titleLooksBold } from "./rendered";

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Escape text for XML and drop characters XML 1.0 forbids. */
export function xmlEscape(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) => (m.length === 2 ? m : ""))
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type Layout = {
  font: string;
  halfPoints: number;
  line: number; // 240 = single, 480 = double
  after: number; // twips after each entry
  hanging: boolean;
  numeric: boolean;
};

function layoutOf(bib: RenderedBibliography): Layout {
  const spacing = bib.format.lineSpacing > 0 ? bib.format.lineSpacing : 1;
  const line = Math.round(240 * spacing);
  return {
    font: bib.fontFamily || "Times New Roman",
    halfPoints: Math.round((bib.fontSizePt || 12) * 2),
    line,
    after: Math.max(0, Math.round((bib.format.entrySpacing || 0) * line)),
    hanging: bib.format.hangingIndent || isNumeric(bib),
    numeric: isNumeric(bib),
  };
}

function rPr(r: Run, extraStyle?: string): string {
  const p: string[] = [];
  if (extraStyle) p.push(`<w:rStyle w:val="${extraStyle}"/>`);
  if (r.bold) p.push("<w:b/><w:bCs/>");
  if (r.italic) p.push("<w:i/><w:iCs/>");
  if (r.smallCaps) p.push("<w:smallCaps/>");
  if (r.underline) p.push('<w:u w:val="single"/>');
  if (r.sup) p.push('<w:vertAlign w:val="superscript"/>');
  else if (r.sub) p.push('<w:vertAlign w:val="subscript"/>');
  return p.length ? `<w:rPr>${p.join("")}</w:rPr>` : "";
}

function runXml(r: Run, style?: string): string {
  if (r.tab) return `<w:r>${rPr(r, style)}<w:tab/></w:r>`;
  if (r.br) return `<w:r>${rPr(r, style)}<w:br/></w:r>`;
  // split on embedded tabs/newlines
  const parts = r.text.split(/(\t|\n)/).filter((x) => x !== "");
  return `<w:r>${rPr(r, style)}${parts
    .map((t) => (t === "\t" ? "<w:tab/>" : t === "\n" ? "<w:br/>" : `<w:t xml:space="preserve">${xmlEscape(t)}</w:t>`))
    .join("")}</w:r>`;
}

class Rels {
  private list: { id: string; type: string; target: string; external?: boolean }[] = [];
  private byUrl = new Map<string, string>();
  add(type: string, target: string, external = false): string {
    const id = `rId${this.list.length + 1}`;
    this.list.push({ id, type, target, external });
    return id;
  }
  hyperlink(url: string): string {
    const known = this.byUrl.get(url);
    if (known) return known;
    const id = this.add(`${NS_R}/hyperlink`, url, true);
    this.byUrl.set(url, id);
    return id;
  }
  xml(): string {
    return `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.list
      .map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${xmlEscape(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`)
      .join("")}</Relationships>`;
  }
}

function runsXml(runs: Run[], rels: Rels): string {
  const out: string[] = [];
  let i = 0;
  while (i < runs.length) {
    const r = runs[i];
    if (r.href && /^(https?:|mailto:)/i.test(r.href)) {
      const href = r.href;
      const group: Run[] = [];
      while (i < runs.length && runs[i].href === href) group.push(runs[i++]);
      const id = rels.hyperlink(href);
      out.push(`<w:hyperlink r:id="${id}" w:history="1">${group.map((g) => runXml(g, "Hyperlink")).join("")}</w:hyperlink>`);
      continue;
    }
    out.push(runXml(r));
    i++;
  }
  return out.join("");
}

function entryPPr(l: Layout): string {
  const tabs = l.numeric ? '<w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs>' : "";
  const ind = l.hanging ? '<w:ind w:left="720" w:hanging="720"/>' : '<w:ind w:left="0" w:firstLine="0"/>';
  return `<w:pPr><w:pStyle w:val="Bibliography"/>${tabs}<w:spacing w:before="0" w:after="${l.after}" w:line="${l.line}" w:lineRule="auto"/>${ind}</w:pPr>`;
}

export function buildDocumentXml(bib: RenderedBibliography, rels: Rels): string {
  const l = layoutOf(bib);
  const bold = titleLooksBold(bib);
  const align = bib.titleStyle?.align ?? "center";
  const paras: string[] = [];
  if (bib.title.trim()) {
    paras.push(
      `<w:p><w:pPr><w:pStyle w:val="BibliographyHeading"/><w:keepNext/><w:spacing w:before="0" w:after="0" w:line="${l.line}" w:lineRule="auto"/><w:ind w:left="0" w:firstLine="0"/><w:jc w:val="${align}"/>${bold ? "<w:rPr><w:b/><w:bCs/></w:rPr>" : ""}</w:pPr>` +
        `<w:r>${bold ? "<w:rPr><w:b/><w:bCs/></w:rPr>" : ""}<w:t xml:space="preserve">${xmlEscape(bib.title.trim())}</w:t></w:r></w:p>`,
    );
  }
  for (const p of entryParagraphs(bib)) {
    paras.push(`<w:p>${entryPPr(l)}${runsXml(paragraphRuns(p), rels)}</w:p>`);
  }
  if (!paras.length) paras.push("<w:p/>");
  const sect =
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>';
  return `${XML_HEAD}<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}"><w:body>${paras.join("")}${sect}</w:body></w:document>`;
}

export function buildStylesXml(bib: RenderedBibliography): string {
  const l = layoutOf(bib);
  const font = xmlEscape(l.font);
  const fonts = `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`;
  const size = `<w:sz w:val="${l.halfPoints}"/><w:szCs w:val="${l.halfPoints}"/>`;
  const ind = l.hanging ? '<w:ind w:left="720" w:hanging="720"/>' : "";
  const tabs = l.numeric ? '<w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs>' : "";
  const bold = titleLooksBold(bib);
  return `${XML_HEAD}<w:styles xmlns:w="${NS_W}" xmlns:r="${NS_R}">` +
    `<w:docDefaults><w:rPrDefault><w:rPr>${fonts}${size}<w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="${l.line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="0" w:line="${l.line}" w:lineRule="auto"/></w:pPr><w:rPr>${fonts}${size}</w:rPr></w:style>` +
    `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="BibliographyHeading"><w:name w:val="Bibliography Heading"/><w:basedOn w:val="Normal"/><w:next w:val="Bibliography"/><w:qFormat/><w:pPr><w:keepNext/><w:jc w:val="${bib.titleStyle?.align ?? "center"}"/></w:pPr>${bold ? "<w:rPr><w:b/><w:bCs/></w:rPr>" : ""}</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Bibliography"><w:name w:val="Bibliography"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="37"/><w:unhideWhenUsed/><w:pPr>${tabs}<w:spacing w:before="0" w:after="${l.after}" w:line="${l.line}" w:lineRule="auto"/>${ind}</w:pPr></w:style>` +
    `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>` +
    `</w:styles>`;
}

const SETTINGS = `${XML_HEAD}<w:settings xmlns:w="${NS_W}"><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

function fontTableXml(font: string): string {
  return `${XML_HEAD}<w:fonts xmlns:w="${NS_W}"><w:font w:name="${xmlEscape(font)}"><w:family w:val="${/sans|arial|helvetica|calibri|verdana/i.test(font) ? "swiss" : "roman"}"/><w:pitch w:val="variable"/></w:font></w:fonts>`;
}

const CONTENT_TYPES = `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
  '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
  "</Types>";

const ROOT_RELS = `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="word/document.xml"/>` +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  `<Relationship Id="rId3" Type="${NS_R}/extended-properties" Target="docProps/app.xml"/>` +
  "</Relationships>";

function coreXml(title: string): string {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  return `${XML_HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${xmlEscape(title)}</dc:title><dc:creator>Bib</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>` +
    "</cp:coreProperties>";
}

const APP_XML = `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Bib</Application><DocSecurity>0</DocSecurity></Properties>`;

/** All package parts as strings (exposed for tests). */
export function docxParts(bib: RenderedBibliography): Record<string, string> {
  const rels = new Rels();
  rels.add(`${NS_R}/styles`, "styles.xml");
  rels.add(`${NS_R}/settings`, "settings.xml");
  rels.add(`${NS_R}/fontTable`, "fontTable.xml");
  const document = buildDocumentXml(bib, rels);
  return {
    "[Content_Types].xml": CONTENT_TYPES,
    "_rels/.rels": ROOT_RELS,
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels.xml(),
    "word/styles.xml": buildStylesXml(bib),
    "word/settings.xml": SETTINGS,
    "word/fontTable.xml": fontTableXml(bib.fontFamily || "Times New Roman"),
    "docProps/core.xml": coreXml(bib.title || "Bibliography"),
    "docProps/app.xml": APP_XML,
  };
}

export async function docxBytes(bib: RenderedBibliography): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import("fflate");
  const parts = docxParts(bib);
  const files: Record<string, Uint8Array> = {};
  for (const [name, xml] of Object.entries(parts)) files[name] = strToU8(xml);
  return zipSync(files, { level: 6, mtime: new Date() });
}

export async function exportDocx(bib: RenderedBibliography): Promise<Blob> {
  const bytes = await docxBytes(bib);
  return new Blob([bytes as BlobPart], { type: DOCX_MIME });
}
