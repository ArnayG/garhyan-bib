"use client";
import { useEffect, useRef, useState } from "react";
import type { RenderedBibliography } from "@/lib/formats/rendered";

type Props = {
  bib: RenderedBibliography;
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

/** The bibliography as it will look in a paper, with copy and download in one place. */
export default function ExportPreview({ bib, onCopy, onExport, onClose }: Props) {
  const [copied, setCopied] = useState<"idle" | "done" | "fail">("idle");
  const copyBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => copyBtn.current?.focus(), []);

  const bold = bib.titleStyle?.bold ?? bib.title === "References";
  const align = bib.titleStyle?.align ?? "center";
  const numeric = !!bib.format.secondFieldAlign;
  const lh = bib.format.lineSpacing >= 2 ? 2 : 1.25;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-label="Export bibliography" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="dialog-head">
          <h2>Export</h2>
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
            {copied === "done" ? "Copied" : copied === "fail" ? "Couldn't copy" : "Click to copy"}
          </button>
          <button type="button" className="close" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <div className="paper-wrap">
          <div className="paper" style={{ lineHeight: lh }}>
            <p className="paper-title" style={{ fontWeight: bold ? 700 : 400, textAlign: align }}>{bib.title}</p>
            <div className={`${bib.format.hangingIndent ? "hanging" : ""}${numeric ? " numeric" : ""}`}>
              {bib.entries.map((e) => (
                <div key={e.id} className="paper-entry" style={{ marginBottom: bib.format.entrySpacing > 1 ? "1em" : 0 }} dangerouslySetInnerHTML={{ __html: e.html }} />
              ))}
            </div>
          </div>
        </div>

        <div className="dialog-foot export-foot">
          <span className="k">Download</span>
          {DOCS.map(([k, l]) => (
            <button key={k} type="button" className="btn small" onClick={() => onExport(k)}>{l}</button>
          ))}
          <span className="k">For reference managers</span>
          {DATA.map(([k, l]) => (
            <button key={k} type="button" className="btn small" onClick={() => onExport(k)}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
