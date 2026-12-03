"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";

type Props = {
  onImport: (text: string) => Promise<string | null>;
  onClose: () => void;
};

export default function ImportDialog({ onImport, onClose }: Props) {
  // Escape closes the dialog wherever focus is.
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const t = useT();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function run(input: string) {
    if (!input.trim()) return;
    setBusy(true);
    setMsg(null);
    const err = await onImport(input);
    setBusy(false);
    if (err) setMsg(err);
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="dialog-head">
          <h2 id="import-title">{t("Import")}</h2>
          <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
        </div>
        <div className="dialog-body">
          <p style={{ color: "var(--faint)", fontSize: 15 }}>
            {t("Paste BibTeX, BibLaTeX, RIS, CSL-JSON, PubMed (NBIB) or a list of links and DOIs, one per line. Or choose a file, including a Bib backup.")}
          </p>
          <label className="field" htmlFor="import-text" style={{ marginTop: 12 }}>
            <span className="sr-only">{t("Text to import")}</span>
            <textarea id="import-text" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={"@article{smith2020,\n  title = {...},\n  ...\n}"} />
          </label>
          {msg && <div className="notice error">{msg}</div>}
        </div>
        <div className="dialog-foot">
          <input
            ref={file}
            type="file"
            accept=".bib,.bibtex,.ris,.json,.nbib,.txt,.csl,.enw,text/plain,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const content = await f.text();
              setText(content.length > 200_000 ? "" : content);
              run(content);
              e.target.value = "";
            }}
          />
          <button type="button" className="btn" onClick={() => file.current?.click()}>{t("Choose file")}</button>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{t("Cancel")}</button>
          <button type="button" className="btn primary" disabled={busy || !text.trim()} onClick={() => run(text)}>
            {busy ? <span className="spin" aria-label={t("Importing")} /> : t("Import")}
          </button>
        </div>
      </div>
    </div>
  );
}
