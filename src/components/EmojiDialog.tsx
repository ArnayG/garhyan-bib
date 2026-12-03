"use client";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

const PICKS = ["📚", "📖", "📝", "✏️", "🎓", "🔬", "🧪", "🧬", "⚖️", "🏛️", "🌍", "🌱", "💡", "🧠", "📊", "💻", "🎨", "🎵", "🎬", "📰", "🩺", "⚙️", "🚀", "⭐"];

/** Keeps the first emoji (one grapheme) of what was typed or pasted, or "" if none. */
export function firstEmoji(raw: string): string {
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(raw.trim())].map((s) => s.segment) : [...raw.trim()];
  const g = seg[0] ?? "";
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g) ? g : "";
}

export default function EmojiDialog({ name, current, onSave, onClose }: { name: string; current: string; onSave: (emoji: string) => void; onClose: () => void }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const custom = firstEmoji(typed);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="emoji-title">
        <div className="dialog-head">
          <h2 id="emoji-title">{t("Emoji for “{name}”", { name })}</h2>
          <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
        </div>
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
      </div>
    </div>
  );
}
