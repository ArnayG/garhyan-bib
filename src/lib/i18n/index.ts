"use client";
/**
 * Interface language. English text is its own key: t("Export") returns the
 * Spanish or Portuguese text when one is chosen, and the English otherwise,
 * so a missing translation never shows a blank. Placeholders look like {n}.
 * Citation language is separate (each project's locale).
 */
import { useSyncExternalStore } from "react";
import parts from "./parts";

export type Lang = "en" | "es" | "pt";
export const LANGS: { code: Lang; name: string }[] = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "pt", name: "Português" },
];

const KEY = "bib:lang";
const DICT: Record<"es" | "pt", Record<string, string>> = { es: {}, pt: {} };
for (const p of parts) {
  Object.assign(DICT.es, p.es);
  Object.assign(DICT.pt, p.pt);
}

let current: Lang = "en";
const listeners = new Set<() => void>();

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "es" || saved === "pt") return saved;
  } catch {}
  const nav = typeof navigator !== "undefined" ? (navigator.languages?.[0] ?? navigator.language ?? "") : "";
  return /^es\b/i.test(nav) ? "es" : /^pt\b/i.test(nav) ? "pt" : "en";
}

let started = false;
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  current = detect();
  document.documentElement.lang = current === "pt" ? "pt-BR" : current;
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      current = detect();
      listeners.forEach((l) => l());
    }
  });
}

export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  if (typeof document !== "undefined") document.documentElement.lang = l === "pt" ? "pt-BR" : l;
  listeners.forEach((fn) => fn());
}

export function getLang(): Lang {
  start();
  return current;
}

type Pattern = { re: RegExp; names: string[]; to: string };
const PATTERNS: Partial<Record<"es" | "pt", Pattern[]>> = {};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Messages made elsewhere with the values already filled in (e.g. server
 * errors) are matched against keys that have {placeholders}, and the values
 * are carried over into the translation.
 */
function byPattern(lang: "es" | "pt", text: string): string | undefined {
  const list = (PATTERNS[lang] ??= Object.entries(DICT[lang])
    .filter(([en]) => /\{\w+\}/.test(en))
    .map(([en, to]) => {
      const names: string[] = [];
      const src = en.split(/(\{\w+\})/).map((part) => {
        const m = part.match(/^\{(\w+)\}$/);
        if (!m) return esc(part);
        names.push(m[1]);
        return "([\\s\\S]+?)";
      }).join("");
      return { re: new RegExp(`^${src}$`), names, to };
    }));
  for (const p of list) {
    const m = text.match(p.re);
    if (m) return p.names.reduce((out, name, i) => out.split(`{${name}}`).join(m[i + 1]), p.to);
  }
  return undefined;
}

/** Translates English text into the chosen language and fills {placeholders}. */
export function translate(lang: Lang, en: string, vars?: Record<string, string | number>): string {
  let s = lang === "en" ? en : (DICT[lang][en] ?? (vars ? undefined : byPattern(lang, en)) ?? en);
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Plain function for code outside components (reads the current language). */
export function t(en: string, vars?: Record<string, string | number>): string {
  return translate(getLang(), en, vars);
}

const subscribe = (fn: () => void) => {
  start();
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** The current language; components re-render when it changes. Always "en" during server rendering. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, () => "en");
}

/** Hook returning a translate function bound to the current language. */
export function useT() {
  const lang = useLang();
  return (en: string, vars?: Record<string, string | number>) => translate(lang, en, vars);
}

/** For the completeness test. */
export const __dict = DICT;
