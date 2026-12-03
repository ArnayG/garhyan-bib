"use client";
import { useEffect, useRef, useState } from "react";
import { normalizeFolder } from "@/lib/folders";
import { useT } from "@/lib/i18n";
import Dialog, { useEscape } from "./Dialog";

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
  useEscape(onClose);
  const start = normalizeFolder(initial);
  const chosen = normalizeFolder(value);
  const picks = folders.filter((f) => f !== start).slice(0, 16);

  return (
    <Dialog
      titleId="folder-title"
      title={title}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(chosen);
      }}
    >
      <div className="dialog-body">
        <label className="field" htmlFor="folder-name">
          <span>{t("Folder")}</span>
          <input id="folder-name" ref={input} value={value} maxLength={120} autoComplete="off" placeholder={t("e.g. School/History")} onChange={(e) => setValue(e.target.value)} />
        </label>
        <p className="folder-hint">{t("Use / for a folder inside a folder.")}</p>
        {picks.length > 0 && (
          <div className="folder-picks" aria-label={t("Existing folders")}>
            {picks.map((f) => (
              <button key={f} type="button" className={`chip${chosen === f ? " on" : ""}`} onClick={() => setValue(f)}>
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
        <button type="submit" className="btn primary" disabled={!chosen || chosen === start}>{t("Save")}</button>
      </div>
    </Dialog>
  );
}
