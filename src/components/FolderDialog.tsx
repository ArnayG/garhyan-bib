"use client";
import { useEffect, useRef, useState } from "react";
import { normalizeFolder } from "@/lib/folders";
import { useT } from "@/lib/i18n";

type Props = {
  title: string;
  initial: string;
  /** Existing folders to pick from. */
  folders: string[];
  /** Label for the button that clears the folder ("No folder", "Remove folder"). */
  clearLabel?: string;
  onSave: (folder: string) => void;
  onClose: () => void;
};

export default function FolderDialog({ title, initial, folders, clearLabel, onSave, onClose }: Props) {
  const t = useT();
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const picks = folders.filter((f) => f !== normalizeFolder(initial)).slice(0, 16);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="dialog narrow"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folder-title"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(normalizeFolder(value));
        }}
      >
        <div className="dialog-head">
          <h2 id="folder-title">{title}</h2>
          <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
        </div>
        <div className="dialog-body">
          <label className="field" htmlFor="folder-name">
            <span>{t("Folder")}</span>
            <input id="folder-name" ref={input} value={value} maxLength={120} autoComplete="off" placeholder={t("e.g. School/History")} onChange={(e) => setValue(e.target.value)} />
          </label>
          <p className="folder-hint">{t("Use / for a folder inside a folder.")}</p>
          {picks.length > 0 && (
            <div className="folder-picks" aria-label={t("Existing folders")}>
              {picks.map((f) => (
                <button key={f} type="button" className={`chip${normalizeFolder(value) === f ? " on" : ""}`} onClick={() => setValue(f)}>
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="dialog-foot">
          {clearLabel && initial && (
            <button type="button" className="btn" onClick={() => onSave("")}>{clearLabel}</button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{t("Cancel")}</button>
          <button type="submit" className="btn primary" disabled={!normalizeFolder(value) || normalizeFolder(value) === normalizeFolder(initial)}>{t("Save")}</button>
        </div>
      </form>
    </div>
  );
}
