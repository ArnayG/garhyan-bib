"use client";
import { memo } from "react";
import type { CiteEngine } from "@/lib/cite/engine";
import type { FieldWarning } from "@/lib/text/clean";
import Entry from "../Entry";

/** Stable (identity-preserving) handlers shared by every row, so rows can skip re-rendering. */
export type RowActions = {
  toggleIntext: (id: string) => void;
  edit: (id: string) => void;
  remove: (id: string) => void;
  select: (id: string, on: boolean, shift: boolean) => void;
  move: (id: string, delta: -1 | 1) => void;
  /** `intext` picks the "In-text citation copied." message over "Citation copied.". */
  copy: (html: string, text: string, intext: boolean) => void;
};

type Props = {
  id: string;
  html: string;
  /** What "Copy" puts on the clipboard. */
  copyHtml: string;
  copyText: string;
  engine: CiteEngine | null;
  warnings: FieldWarning[];
  fresh: boolean;
  open: boolean;
  selected: boolean;
  movable: boolean;
  canUp?: boolean;
  canDown?: boolean;
  /** Whether copying the in-text citation says so in its toast. */
  intextToast: boolean;
  actions: RowActions;
};

/** One bibliography entry. Memoized: typing in the add bar doesn't re-render the list. */
function EntryRow({ id, html, copyHtml, copyText, engine, warnings, fresh, open, selected, movable, canUp, canDown, intextToast, actions }: Props) {
  return (
    <Entry
      id={id}
      html={html}
      engine={engine}
      warnings={warnings}
      fresh={fresh}
      open={open}
      onToggleIntext={() => actions.toggleIntext(id)}
      onEdit={() => actions.edit(id)}
      onDelete={() => actions.remove(id)}
      selected={selected}
      onSelect={(on, shift) => actions.select(id, on, shift)}
      onMove={movable ? (d) => actions.move(id, d) : undefined}
      canUp={canUp}
      canDown={canDown}
      onCopy={() => actions.copy(copyHtml, copyText, false)}
      onCopyIntext={(h, text) => actions.copy(h, text, intextToast)}
    />
  );
}

export default memo(EntryRow);
