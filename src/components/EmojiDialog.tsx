"use client";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import Dialog, { useEscape } from "./Dialog";

const PICKS = ["📚", "📖", "📝", "✏️", "🎓", "🔬", "🧪", "🧬", "⚖️", "🏛️", "🌍", "🌱", "💡", "🧠", "📊", "💻", "🎨", "🎵", "🎬", "📰", "🩺", "⚙️", "🚀", "⭐"];

/** Keeps the first emoji (one grapheme) of what was typed or pasted, or "" if none. */
let graphemes: Intl.Segmenter | undefined;
export function firstEmoji(raw: string): string {
  const s = raw.trim();
  let g: string;
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    graphemes ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
    g = graphemes.segment(s)[Symbol.iterator]().next().value?.segment ?? "";
  } else g = [...s][0] ?? "";
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g) ? g : "";
}

export default function EmojiDialog({ name, current, onSave, onClose }: { name: string; current: string; onSave: (emoji: string) => void; onClose: () => void }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  useEscape(onClose);
  const custom = firstEmoji(typed);

  return (
    <Dialog titleId="emoji-title" title={t("Emoji for “{name}”", { name })} onClose={onClose}>
      <div className="dialog-body">
        <div className="emoji-grid" role="group" aria-label={t("Pick an emoji")}>
          {PICKS.map((e) => (
            <button key={e} type="button" className={e === current ? "on" : ""} aria-label={t("Use {emoji}", { emoji: e })} onClick={() => onSave(e)}>{e}</button>
          ))}
        </div>
        <form
          className="emoji-custom"
          onSubmit={(e) => {
            e.preventDefault();
            if (custom) onSave(custom);
          }}
        >
          <label className="field" htmlFor="emoji-own">
            <span>{t("Or type or paste any emoji")}</span>
            <input id="emoji-own" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" maxLength={16} />
          </label>
          <button type="submit" className="btn" disabled={!custom}>{t("Use {emoji}", { emoji: custom })}</button>
        </form>
      </div>
      <div className="dialog-foot">
        {current && <button type="button" className="btn" onClick={() => onSave("")}>{t("No emoji")}</button>}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>{t("Cancel")}</button>
      </div>
    </Dialog>
  );
}
