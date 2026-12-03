"use client";
import { LANGS, setLang, useLang, type Lang } from "@/lib/i18n";

/** Interface language picker for the footer. Citations keep their own language. */
export default function LangSwitch() {
  const lang = useLang();
  return (
    <label className="lang-switch">
      <span className="sr-only">Language</span>
      <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language / Idioma">
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>{l.name}</option>
        ))}
      </select>
    </label>
  );
}
