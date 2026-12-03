"use client";
import { useRef, useState } from "react";

type Props = {
  onImport: (text: string) => Promise<string | null>;
  onClose: () => void;
};

export default function ImportDialog({ onImport, onClose }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function run(t: string) {
    if (!t.trim()) return;
    setBusy(true);
    setMsg(null);
    const err = await onImport(t);
    setBusy(false);
    if (err) setMsg(err);
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="import-title" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="dialog-head">
          <h2 id="import-title">Import</h2>
          <button type="button" className="close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="dialog-body">
          <p style={{ color: "var(--faint)", fontSize: 15 }}>
            Paste BibTeX, BibLaTeX, RIS, CSL-JSON, PubMed (NBIB) or a list of links and DOIs, one per line. Or choose a file, including a Bib backup.
          </p>
          <label className="field" htmlFor="import-text" style={{ marginTop: 12 }}>
            <span className="sr-only">Text to import</span>
            <textarea id="import-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={"@article{smith2020,\n  title = {...},\n  ...\n}"} />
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
              const t = await f.text();
              setText(t.length > 200_000 ? "" : t);
              run(t);
              e.target.value = "";
            }}
          />
          <button type="button" className="btn" onClick={() => file.current?.click()}>Choose file</button>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={busy || !text.trim()} onClick={() => run(text)}>
            {busy ? <span className="spin" aria-label="Importing" /> : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
