"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RenderedBibliography } from "@/lib/formats/rendered";
import { useT } from "@/lib/i18n";

export type PaperSettings = { font: string; size: number; spacing: "style" | "1" | "1.5" | "2" };
export const DEFAULT_PAPER: PaperSettings = { font: "Times New Roman", size: 12, spacing: "style" };
export const FONTS = ["Times New Roman", "Arial", "Calibri", "Cambria", "Georgia", "Garamond", "Helvetica", "Book Antiqua"];
const SIZES = [10, 11, 12, 13, 14];

/** Applies font, size and line spacing to a rendered bibliography for copying and downloads. */
export function withPaper(bib: RenderedBibliography, p: PaperSettings): RenderedBibliography {
  return {
    ...bib,
    fontFamily: p.font,
    fontSizePt: p.size,
    format: p.spacing === "style" ? bib.format : { ...bib.format, lineSpacing: Number(p.spacing) },
  };
}

type Props = {
  bib: RenderedBibliography;
  paper: PaperSettings;
  onPaper: (p: PaperSettings) => void;
  /** Shown when only some sources are selected. */
  scope?: string;
  onCopy: () => Promise<boolean>;
  onExport: (kind: string) => void;
  onClose: () => void;
};

const DOCS: [string, string][] = [
  ["docx", "Word"],
  ["gdocs", "Google Docs"],
  ["pdf", "PDF"],
  ["rtf", "RTF"],
  ["html", "HTML"],
  ["txt", "Text"],
];
const DATA: [string, string][] = [
  ["bibtex", "BibTeX"],
  ["biblatex", "BibLaTeX"],
  ["ris", "RIS"],
  ["csl", "CSL-JSON"],
];

/** Words as a word processor counts them: runs of non-space characters. */
export function countWords(text: string): number {
  const t = text.replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/gi, "x").trim();
  return t ? t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
}

/** The bibliography as it will look in a paper, with copy and download in one place. */
export default function ExportPreview({ bib, paper, onPaper, scope, onCopy, onExport, onClose }: Props) {
  const t = useT();
  const [copied, setCopied] = useState<"idle" | "done" | "fail">("idle");
  const copyBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => copyBtn.current?.focus(), []);

  const bold = bib.titleStyle?.bold ?? bib.title === "References";
  const align = bib.titleStyle?.align ?? "center";
  const numeric = !!bib.format.secondFieldAlign;
  const ls = bib.format.lineSpacing || 1;
  const lh = ls >= 2 ? 2 : ls >= 1.5 ? 1.6 : 1.25;
  const sans = /arial|calibri|helvetica/i.test(paper.font);
  const words = useMemo(() => countWords([bib.title, ...bib.entries.map((e) => e.text ?? e.html.replace(/<[^>]+>/g, " "))].join(" ")), [bib.title, bib.entries]);
  const n = bib.entries.length;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-label={t("Export bibliography")} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="dialog-head">
          <h2>{t("Export")}</h2>
          <button
            ref={copyBtn}
            type="button"
            className="btn primary copy-btn"
            onClick={async () => {
              const ok = await onCopy();
              setCopied(ok ? "done" : "fail");
              setTimeout(() => setCopied("idle"), 2200);
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="8" y="8" width="12" height="12" rx="2" />
              <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
            </svg>
            {copied === "done" ? t("Copied") : copied === "fail" ? t("Couldn't copy") : t("Click to copy")}
          </button>
          <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
        </div>

        <div className="paper-bar">
          <span className="scope" title={t("Words in the reference list, including its heading")}>
            {scope ? `${scope} · ` : ""}{n === 1 ? t("1 source") : t("{n} sources", { n })} · {words === 1 ? t("1 word") : t("{n} words", { n: words.toLocaleString() })}
          </span>
          <label>
            <span>{t("Font")}</span>
            <select value={paper.font} onChange={(e) => onPaper({ ...paper, font: e.target.value })}>
              {FONTS.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          <label>
            <span>{t("Size")}</span>
            <select value={paper.size} onChange={(e) => onPaper({ ...paper, size: Number(e.target.value) })}>
              {SIZES.map((n) => <option key={n} value={n}>{n} pt</option>)}
            </select>
          </label>
          <label>
            <span>{t("Spacing")}</span>
            <select value={paper.spacing} onChange={(e) => onPaper({ ...paper, spacing: e.target.value as PaperSettings["spacing"] })}>
              <option value="style">{t("As the style says")}</option>
              <option value="1">{t("Single")}</option>
              <option value="1.5">1.5</option>
              <option value="2">{t("Double")}</option>
            </select>
          </label>
        </div>
        <div className="paper-wrap">
          <div className="paper" style={{ lineHeight: lh, fontFamily: `"${paper.font}", ${sans ? "Arial, sans-serif" : "Times, serif"}`, fontSize: `${(paper.size / 12) * 17}px` }}>
            <p className="paper-title" style={{ fontWeight: bold ? 700 : 400, textAlign: align }}>{bib.title}</p>
            <div className={`${bib.format.hangingIndent ? "hanging" : ""}${numeric ? " numeric" : ""}`}>
              {bib.entries.map((e) => (
                <div key={e.id} className="paper-entry" style={{ marginBottom: bib.format.entrySpacing > 1 ? "1em" : 0 }} dangerouslySetInnerHTML={{ __html: e.html }} />
              ))}
            </div>
          </div>
        </div>

        <div className="dialog-foot export-foot">
          <span className="k">{t("Download")}</span>
          {DOCS.map(([k, l]) => (
            <button key={k} type="button" className="btn small" onClick={() => onExport(k)}>{k === "txt" ? t("Text") : l}</button>
          ))}
          <span className="k">{t("For reference managers")}</span>
          {DATA.map(([k, l]) => (
            <button key={k} type="button" className="btn small" onClick={() => onExport(k)}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
