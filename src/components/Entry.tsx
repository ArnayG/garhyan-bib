"use client";
import { useMemo, useState } from "react";
import type { CiteEngine } from "@/lib/cite/engine";
import type { FieldWarning } from "@/lib/text/clean";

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
  const [locator, setLocator] = useState("");
  const [label, setLabel] = useState("page");
  const note = engine?.info.class === "note";

  const cites = useMemo(() => {
    if (!open || !engine) return null;
    const base = { id, ...(locator.trim() ? { locator: locator.trim(), label: label === "timestamp" ? "page" : label } : {}) };
    try {
      if (note) {
        return { main: engine.citation([base], "note"), narrative: null };
      }
      return { main: engine.citation([base], "parenthetical"), narrative: engine.citation([base], "narrative") };
    } catch {
      return null;
    }
  }, [open, engine, id, locator, label, note]);

  return (
    <li className={`entry${fresh ? " fresh" : ""}${selected ? " selected" : ""}`} id={`e-${id}`}>
      <div className="cite" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="entry-tools">
        {onSelect && (
          <input
            type="checkbox"
            className="pick"
            aria-label="Select this source"
            checked={!!selected}
            onChange={() => {}}
            onClick={(e) => onSelect(!selected, e.shiftKey)}
          />
        )}
        <button type="button" className="link-btn" onClick={onCopy}>Copy</button>
        <button type="button" className="link-btn" aria-expanded={open} onClick={onToggleIntext}>
          {note ? "Footnote" : "In-text"}
        </button>
        <button type="button" className="link-btn" onClick={onEdit}>Edit</button>
        <button type="button" className="link-btn" onClick={onDelete}>Delete</button>
        {onMove && (
          <span className="order-btns">
            <button type="button" className="link-btn" aria-label="Move up" title="Move up (numbered styles list sources in the order you cite them)" disabled={!canUp} onClick={() => onMove(-1)}>↑</button>
            <button type="button" className="link-btn" aria-label="Move down" title="Move down" disabled={!canDown} onClick={() => onMove(1)}>↓</button>
          </span>
        )}
        <span className="spacer" />
        {warnings.length > 0 && (
          <button type="button" className="link-btn warn" onClick={onEdit} title={warnings.map((w) => w.message).join("\n")}>
            {warnings.length === 1 ? warnings[0].message : `${warnings.length} things to check`}
          </button>
        )}
      </div>
      {open && (
        <div className="intext">
          {cites?.main && (
            <div className="intext-row">
              <span className="k">{note ? "Footnote" : "Parenthetical"}</span>
              <span className="v" dangerouslySetInnerHTML={{ __html: cites.main.html }} />
              <button type="button" className="link-btn" onClick={() => onCopyIntext(cites.main.html, cites.main.text)}>Copy</button>
            </div>
          )}
          {cites?.narrative && cites.narrative.text && cites.narrative.text !== cites.main.text && (
            <div className="intext-row">
              <span className="k">Narrative</span>
              <span className="v" dangerouslySetInnerHTML={{ __html: cites.narrative.html }} />
              <button type="button" className="link-btn" onClick={() => onCopyIntext(cites.narrative!.html, cites.narrative!.text)}>Copy</button>
            </div>
          )}
          <div className="intext-row">
            <span className="k">
              <select aria-label="Locator type" value={label} onChange={(e) => setLabel(e.target.value)} style={{ border: 0, background: "none", color: "var(--faint)", padding: 0 }}>
                {LOCATOR_LABELS.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </span>
            <input aria-label="Locator" placeholder="e.g. 12 or 12-15" value={locator} onChange={(e) => setLocator(e.target.value)} />
          </div>
        </div>
      )}
    </li>
  );
}
