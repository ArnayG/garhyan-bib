/** HTML exports: standalone document, clipboard fragment (inline styles), plain text. */
import type { RenderedBibliography, Run } from "./rendered";
import { entryParagraphs, escapeHtml, isNumeric, paragraphRuns, runsToText, titleLooksBold } from "./rendered";

function runHtml(r: Run, inlineStyles: boolean): string {
  if (r.tab) return inlineStyles ? '<span style="mso-tab-count:1">&#9;</span>' : "";
  if (r.br) return "<br>";
  let s = escapeHtml(r.text);
  if (r.smallCaps) s = `<span style="font-variant:small-caps">${s}</span>`;
  if (r.sup) s = `<sup>${s}</sup>`;
  if (r.sub) s = `<sub>${s}</sub>`;
  if (r.underline) s = inlineStyles ? `<span style="text-decoration:underline">${s}</span>` : `<u>${s}</u>`;
  if (r.bold) s = `<b>${s}</b>`;
  if (r.italic) s = `<i>${s}</i>`;
  if (r.href) s = `<a href="${escapeHtml(r.href)}">${s}</a>`;
  return s;
}

function runsHtml(runs: Run[], inline: boolean): string {
  // merge adjacent link runs into one <a>
  const out: string[] = [];
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    if (r.href) {
      const group: Run[] = [];
      while (i < runs.length && runs[i].href === r.href) group.push({ ...runs[i++], href: undefined });
      i--;
      out.push(`<a href="${escapeHtml(r.href)}">${group.map((g) => runHtml(g, inline)).join("")}</a>`);
    } else out.push(runHtml(r, inline));
  }
  return out.join("");
}

function metrics(bib: RenderedBibliography) {
  const font = bib.fontFamily || "Times New Roman";
  const size = bib.fontSizePt || 12;
  const spacing = bib.format.lineSpacing > 0 ? bib.format.lineSpacing : 1;
  const numeric = isNumeric(bib);
  return {
    font,
    fontCss: `'${font.replace(/'/g, "")}', ${/sans|arial|helvetica|calibri|verdana/i.test(font) ? "sans-serif" : "serif"}`,
    size,
    lineHeightPct: Math.round(spacing * 100),
    afterPt: Math.round((bib.format.entrySpacing || 0) * spacing * size * 1.15 * 10) / 10,
    hanging: bib.format.hangingIndent || numeric,
    numeric,
  };
}

export function exportHtml(bib: RenderedBibliography): string {
  const m = metrics(bib);
  const bold = titleLooksBold(bib);
  const entries = entryParagraphs(bib).map((p) => {
    if (p.label) return `<div class="entry numbered"><span class="num">${runsHtml(p.label, false)}</span><span class="text">${runsHtml(p.body, false)}</span></div>`;
    return `<div class="entry">${runsHtml(p.body, false)}</div>`;
  });
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(bib.title || "Bibliography")}</title>
<style>
  body { font-family: ${m.fontCss}; font-size: ${m.size}pt; line-height: ${m.lineHeightPct / 100}; color: #000; background: #fff; max-width: 6.5in; margin: 1in auto; padding: 0 16px; }
  h1 { font-size: 1em; font-weight: ${bold ? "bold" : "normal"}; text-align: ${bib.titleStyle?.align ?? "center"}; margin: 0; }
  .entry { margin: 0 0 ${m.afterPt}pt 0; ${m.hanging ? "padding-left: 0.5in; text-indent: -0.5in;" : ""} overflow-wrap: anywhere; }
  .entry.numbered { display: flex; padding-left: 0; text-indent: 0; }
  .entry .num { flex: 0 0 0.5in; }
  .entry .text { flex: 1; min-width: 0; }
  a { color: inherit; }
  @media print { body { margin: 0; max-width: none; } }
</style>
</head>
<body>
${bib.title.trim() ? `<h1>${escapeHtml(bib.title.trim())}</h1>\n` : ""}${entries.join("\n")}
</body>
</html>
`;
}

export type ClipboardOptions = { includeTitle?: boolean };

/**
 * HTML fragment for ClipboardItem("text/html"). Inline styles only (Google Docs drops
 * classes); Word and Docs both keep italics, hanging indent and line spacing.
 */
export function bibliographyClipboardHtml(bib: RenderedBibliography, opts: ClipboardOptions = {}): string {
  const m = metrics(bib);
  const base = `font-family:${m.fontCss.replace(/'/g, "&#39;")};font-size:${m.size}pt;line-height:${m.lineHeightPct}%;margin-top:0;`;
  const pStyle = `${base}margin-bottom:${m.afterPt}pt;${m.hanging ? "margin-left:0.5in;text-indent:-0.5in;" : "margin-left:0;text-indent:0;"}`;
  const parts: string[] = [];
  if (opts.includeTitle && bib.title.trim()) {
    const bold = titleLooksBold(bib);
    parts.push(`<p style="${base}margin-bottom:0;text-align:${bib.titleStyle?.align ?? "center"};">${bold ? "<b>" : ""}${escapeHtml(bib.title.trim())}${bold ? "</b>" : ""}</p>`);
  }
  for (const p of entryParagraphs(bib)) {
    parts.push(`<p style="${pStyle}">${runsHtml(paragraphRuns(p), true)}</p>`);
  }
  return `<meta charset="utf-8"><div>${parts.join("")}</div>`;
}

export function bibliographyPlainText(bib: RenderedBibliography, opts: ClipboardOptions = {}): string {
  const sep = bib.format.entrySpacing > 0 ? "\n\n" : "\n";
  const lines = entryParagraphs(bib).map((p, i) => {
    const fromRuns = runsToText(paragraphRuns(p)).replace(/\t/, p.label ? " " : "\t");
    return (fromRuns || bib.entries[i].text || "").replace(/\s*\n\s*/g, " ").trim();
  });
  const body = lines.join(sep);
  return opts.includeTitle && bib.title.trim() ? `${bib.title.trim()}\n\n${body}` : body;
}
