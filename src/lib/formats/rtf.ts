/** RTF export of a rendered bibliography (opens in Word, Pages, TextEdit, LibreOffice). */
import type { RenderedBibliography, Run } from "./rendered";
import { entryParagraphs, isNumeric, paragraphRuns, titleLooksBold } from "./rendered";

/** Escape text for RTF: \ { } escaped, non-ASCII as \uN? (UTF-16 units, signed). */
export function rtfEscape(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const ch = s[i];
    if (ch === "\\" || ch === "{" || ch === "}") out += "\\" + ch;
    else if (ch === "\t") out += "\\tab ";
    else if (ch === "\n") out += "\\line ";
    else if (ch === "\r") continue;
    else if (c === 0xa0) out += "\\~";
    else if (c < 0x20) continue;
    else if (c < 0x80) out += ch;
    else out += `\\u${c > 32767 ? c - 65536 : c}?`;
  }
  return out;
}

function runRtf(r: Run): string {
  if (r.tab) return "\\tab ";
  if (r.br) return "\\line ";
  const codes: string[] = [];
  if (r.bold) codes.push("\\b");
  if (r.italic) codes.push("\\i");
  if (r.smallCaps) codes.push("\\scaps");
  if (r.underline) codes.push("\\ul");
  if (r.sup) codes.push("\\super");
  else if (r.sub) codes.push("\\sub");
  const body = rtfEscape(r.text);
  if (r.href) {
    const inner = `{${codes.join("")}\\ul\\cf1 ${body}}`;
    return `{\\field{\\*\\fldinst{HYPERLINK "${r.href.replace(/["\\{}]/g, (x) => encodeURIComponent(x))}"}}{\\fldrslt ${inner}}}`;
  }
  return codes.length ? `{${codes.join("")} ${body}}` : body;
}

export function exportRtf(bib: RenderedBibliography): string {
  const font = (bib.fontFamily || "Times New Roman").replace(/[\\{};]/g, "");
  const fs = Math.round((bib.fontSizePt || 12) * 2);
  const spacing = bib.format.lineSpacing > 0 ? bib.format.lineSpacing : 1;
  const sl = Math.round(240 * spacing);
  const sa = Math.max(0, Math.round((bib.format.entrySpacing || 0) * sl));
  const numeric = isNumeric(bib);
  const hanging = bib.format.hangingIndent || numeric;
  const lines: string[] = [];
  lines.push(`{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1{\\fonttbl{\\f0\\froman\\fcharset0 ${font};}}{\\colortbl;\\red5\\green99\\blue193;}`);
  lines.push(`{\\info{\\title ${rtfEscape(bib.title || "Bibliography")}}}`);
  lines.push("\\paperw12240\\paperh15840\\margl1440\\margr1440\\margt1440\\margb1440\\widowctrl");
  lines.push(`\\f0\\fs${fs}`);
  if (bib.title.trim()) {
    const align = bib.titleStyle?.align === "left" ? "\\ql" : "\\qc";
    const b = titleLooksBold(bib);
    lines.push(`\\pard\\plain\\f0\\fs${fs}${align}\\sl${sl}\\slmult1\\sb0\\sa0\\keepn ${b ? "{\\b " : ""}${rtfEscape(bib.title.trim())}${b ? "}" : ""}\\par`);
  }
  const ind = hanging ? "\\fi-720\\li720" : "\\fi0\\li0";
  const tabs = numeric ? "\\tx720" : "";
  for (const p of entryParagraphs(bib)) {
    lines.push(`\\pard\\plain\\f0\\fs${fs}\\ql${ind}${tabs}\\sl${sl}\\slmult1\\sb0\\sa${sa} ${paragraphRuns(p).map(runRtf).join("")}\\par`);
  }
  lines.push("}");
  return lines.join("\n");
}
