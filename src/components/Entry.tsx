"use client";
import { useMemo, useState } from "react";
import type { CiteEngine } from "@/lib/cite/engine";
import type { FieldWarning } from "@/lib/text/clean";
import { useT } from "@/lib/i18n";

const LOCATOR_LABELS: [string, string][] = [
  ["page", "Page"], ["chapter", "Chapter"], ["section", "Section"], ["paragraph", "Paragraph"],
  ["figure", "Figure"], ["line", "Line"], ["volume", "Volume"], ["verse", "Verse"], ["timestamp", "Time"],
];

type Props = {
  id: string;
  html: string;
  engine: CiteEngine | null;
  warnings: FieldWarning[];
  fresh: boolean;
  open: boolean;
  onToggleIntext: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onCopy: () => void;
  onCopyIntext: (html: string, text: string) => void;
  selected?: boolean;
  onSelect?: (on: boolean, shift: boolean) => void;
  /** Numbered styles: move this source up or down the list. */
  onMove?: (delta: -1 | 1) => void;
  canUp?: boolean;
  canDown?: boolean;
};

export default function Entry({ id, html, engine, warnings, fresh, open, onToggleIntext, onEdit, onDelete, onCopy, onCopyIntext, selected, onSelect, onMove, canUp, canDown }: Props) {
  const t = useT();
  const [locator, setLocator] = useState("");
  const [label, setLabel] = useState("page");
  const note = engine?.info.class === "note";

  const cites = useMemo(() => {
    if (!open || !engine) return null;
    const loc = locator.trim();
    // "timestamp" isn't a CSL locator label, so a time is passed as a "page" locator.
    const base = { id, ...(loc ? { locator: loc, label: label === "timestamp" ? "page" : label } : {}) };
    try {
      if (note) return { main: engine.citation([base], "note"), narrative: null };
      const main = engine.citation([base], "parenthetical");
      const narrative = engine.citation([base], "narrative");
      // Only offer the narrative form when it reads differently.
      return { main, narrative: narrative.text && narrative.text !== main.text ? narrative : null };
    } catch {
      return null;
    }
  }, [open, engine, id, locator, label, note]);
  const main = cites?.main;
  const narrative = cites?.narrative;

  return (
    <li className={`entry${fresh ? " fresh" : ""}${selected ? " selected" : ""}`} id={`e-${id}`}>
      <div className="cite" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="entry-tools">
        {onSelect && (
          <input
            type="checkbox"
            className="pick"
            aria-label={t("Select this source")}
            checked={!!selected}
            onChange={() => {}}
            onClick={(e) => onSelect(!selected, e.shiftKey)}
          />
        )}
        <button type="button" className="link-btn" onClick={onCopy}>{t("Copy")}</button>
        <button type="button" className="link-btn" aria-expanded={open} onClick={onToggleIntext}>
          {note ? t("Footnote") : t("In-text")}
        </button>
        <button type="button" className="link-btn" onClick={onEdit}>{t("Edit")}</button>
        <button type="button" className="link-btn" onClick={onDelete}>{t("Delete")}</button>
        {onMove && (
          <span className="order-btns">
            <button type="button" className="link-btn" aria-label={t("Move up")} title={t("Move up (numbered styles list sources in the order you cite them)")} disabled={!canUp} onClick={() => onMove(-1)}>↑</button>
            <button type="button" className="link-btn" aria-label={t("Move down")} title={t("Move down")} disabled={!canDown} onClick={() => onMove(1)}>↓</button>
          </span>
        )}
        <span className="spacer" />
        {warnings.length > 0 && (
          <button type="button" className="link-btn warn" onClick={onEdit} title={warnings.map((w) => t(w.message)).join("\n")}>
            {warnings.length === 1 ? t(warnings[0].message) : t("{n} things to check", { n: warnings.length })}
          </button>
        )}
      </div>
      {open && (
        <div className="intext">
          {main && (
            <div className="intext-row">
              <span className="k">{note ? t("Footnote") : t("Parenthetical")}</span>
              <span className="v" dangerouslySetInnerHTML={{ __html: main.html }} />
              <button type="button" className="link-btn" onClick={() => onCopyIntext(main.html, main.text)}>{t("Copy")}</button>
            </div>
          )}
          {narrative && (
            <div className="intext-row">
              <span className="k">{t("Narrative")}</span>
              <span className="v" dangerouslySetInnerHTML={{ __html: narrative.html }} />
              <button type="button" className="link-btn" onClick={() => onCopyIntext(narrative.html, narrative.text)}>{t("Copy")}</button>
            </div>
          )}
          <div className="intext-row">
            <span className="k">
              <select aria-label={t("Locator type")} value={label} onChange={(e) => setLabel(e.target.value)} style={{ border: 0, background: "none", color: "var(--faint)", padding: 0 }}>
                {LOCATOR_LABELS.map(([v, l]) => (
                  <option key={v} value={v}>{t(l)}</option>
                ))}
              </select>
            </span>
            <input aria-label={t("Locator")} placeholder={t("e.g. 12 or 12-15")} value={locator} onChange={(e) => setLocator(e.target.value)} />
          </div>
        </div>
      )}
    </li>
  );
}
