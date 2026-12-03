"use client";
import { useT } from "@/lib/i18n";

export default function ThemeToggle() {
  const t = useT();
  function toggle() {
    const root = document.documentElement;
    const dark =
      root.dataset.theme === "dark" ||
      (!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
    const next = dark ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
  }

  return (
    <button type="button" className="theme" onClick={toggle}>
      <span className="theme-dark">{t("Dark")}</span>
      <span className="theme-light">{t("Light")}</span>
    </button>
  );
}
