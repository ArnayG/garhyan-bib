"use client";
import { LANGS, setLang, useLang, useT, type Lang } from "@/lib/i18n";

/** Interface language picker for the footer. Citations keep their own language. */
export default function LangSwitch() {
  const lang = useLang();
  const t = useT();
  return (
    <label className="lang-switch">
      <span className="sr-only">{t("Interface language")}</span>
      <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language / Idioma">
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>{l.name}</option>
        ))}
      </select>
    </label>
  );
}
