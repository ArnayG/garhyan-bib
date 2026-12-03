"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { POPULAR_STYLES, loadStyleIndex, searchStyles } from "@/lib/cite/styles";
import { useT } from "@/lib/i18n";

type Row = { id: string; title: string; sub?: string };

export const LANGUAGES: [string, string][] = [
  ["", "Style default"],
  ["en-US", "English (US)"], ["en-GB", "English (UK)"], ["de-DE", "Deutsch"], ["fr-FR", "Français"],
  ["es-ES", "Español"], ["it-IT", "Italiano"], ["pt-BR", "Português (Brasil)"], ["pt-PT", "Português (Portugal)"],
  ["nl-NL", "Nederlands"], ["sv-SE", "Svenska"], ["da-DK", "Dansk"], ["nb-NO", "Norsk"], ["fi-FI", "Suomi"],
  ["pl-PL", "Polski"], ["cs-CZ", "Čeština"], ["ru-RU", "Русский"], ["uk-UA", "Українська"], ["tr-TR", "Türkçe"],
  ["el-GR", "Ελληνικά"], ["ar", "العربية"], ["he-IL", "עברית"], ["zh-CN", "中文 (简体)"], ["zh-TW", "中文 (繁體)"],
  ["ja-JP", "日本語"], ["ko-KR", "한국어"], ["vi-VN", "Tiếng Việt"], ["id-ID", "Bahasa Indonesia"], ["th-TH", "ไทย"],
  ["hu-HU", "Magyar"], ["ro-RO", "Română"], ["ca-AD", "Català"], ["hr-HR", "Hrvatski"], ["sk-SK", "Slovenčina"],
  ["sl-SI", "Slovenščina"], ["bg-BG", "Български"], ["et-EE", "Eesti"], ["lt-LT", "Lietuvių"], ["lv-LV", "Latviešu"],
  ["fa-IR", "فارسی"], ["af-ZA", "Afrikaans"], ["eu", "Euskara"], ["is-IS", "Íslenska"],
];

type Props = {
  styleId: string;
  locale: string;
  onPick: (id: string) => void;
  onLocale: (locale: string) => void;
  onClose: () => void;
};

export default function StylePicker({ styleId, locale, onPick, onLocale, onClose }: Props) {
  const t = useT();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState<Awaited<ReturnType<typeof loadStyleIndex>> | null>(null);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.focus();
    loadStyleIndex().then(setIndex).catch(() => {});
  }, []);

  const rows: Row[] = useMemo(() => {
    if (!q.trim()) return POPULAR_STYLES.map((s) => ({ id: s.id, title: s.label, sub: s.title }));
    if (!index) return [];
    return searchStyles(q, index, 60).map((s) => ({ id: s.id, title: s.title, sub: s.dependent ? "Journal style" : undefined }));
  }, [q, index]);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="style-title">
        <div className="dialog-head">
          <h2 id="style-title">{t("Citation style")}</h2>
          <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
        </div>
        <div className="dialog-body">
          <input
            ref={input}
            className="search-input"
            placeholder={index ? t("Search {n} styles, e.g. Nature, IEEE, Harvard", { n: index.length.toLocaleString() }) : t("Search styles")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === "Enter" && rows[active]) { e.preventDefault(); onPick(rows[active].id); }
              else if (e.key === "Escape") onClose();
            }}
            aria-label={t("Search citation styles")}
          />
          <div className="style-list" ref={list} role="listbox" aria-label={t("Styles")}>
            {!q.trim() && <div className="list-label">{t("Popular")}</div>}
            {q.trim() && index && rows.length === 0 && <p style={{ padding: "12px 10px", color: "var(--faint)" }}>{t("No styles match.")}</p>}
            {rows.map((r, i) => (
              <button
                key={r.id}
                type="button"
                role="option"
                aria-selected={r.id === styleId}
                data-i={i}
                className={`style-item${i === active ? " active" : ""}${r.id === styleId ? " current" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => onPick(r.id)}
              >
                {r.title}
                {r.sub && <span className="sub">{r.sub === "Journal style" ? t("Journal style") : r.sub}</span>}
              </button>
            ))}
          </div>
        </div>
        <div className="dialog-foot">
          <label htmlFor="lang" style={{ color: "var(--faint)", fontSize: 15 }}>{t("Citation language")}</label>
          <select
            id="lang"
            className="picker"
            value={locale}
            onChange={(e) => onLocale(e.target.value)}
            style={{ padding: "6px 8px" }}
          >
            {LANGUAGES.map(([id, name]) => (
              <option key={id} value={id}>{id === "" ? t("Style default") : name}</option>
            ))}
          </select>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{t("Done")}</button>
        </div>
      </div>
    </div>
  );
}
