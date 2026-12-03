"use client";
/**
 * Interface language. English text is its own key: t("Export") returns the
 * Spanish or Portuguese text when one is chosen, and the English otherwise,
 * so a missing translation never shows a blank. Placeholders look like {n}.
 * Citation language is separate (each project's locale).
 */
import { useCallback, useSyncExternalStore } from "react";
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
const notify = () => listeners.forEach((fn) => fn());
const setDocumentLang = (l: Lang) => (document.documentElement.lang = l === "pt" ? "pt-BR" : l);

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
  setDocumentLang(current);
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      current = detect();
      notify();
    }
  });
}

export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  if (typeof document !== "undefined") setDocumentLang(l);
  notify();
}

function getLang(): Lang {
  start();
  return current;
}

type Pattern = { re: RegExp; names: string[]; to: string };
const PATTERNS: Partial<Record<"es" | "pt", Pattern[]>> = {};
/** Results of byPattern, including misses, so each text is matched against the patterns once. */
const MATCHED: Record<"es" | "pt", Map<string, string | undefined>> = { es: new Map(), pt: new Map() };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Messages made elsewhere with the values already filled in (e.g. server
 * errors) are matched against keys that have {placeholders}, and the values
 * are carried over into the translation.
 */
function byPattern(lang: "es" | "pt", text: string): string | undefined {
  const seen = MATCHED[lang];
  if (seen.has(text)) return seen.get(text);
  if (seen.size > 2000) seen.clear();
  const result = matchPattern(lang, text);
  seen.set(text, result);
  return result;
}

function matchPattern(lang: "es" | "pt", text: string): string | undefined {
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

const subscribe = (fn: () => void) => {
  start();
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** The current language; components re-render when it changes. Always "en" during server rendering. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, () => "en");
}

/** Hook returning a translate function bound to the current language (stable while it stays the same). */
export function useT() {
  const lang = useLang();
  return useCallback((en: string, vars?: Record<string, string | number>) => translate(lang, en, vars), [lang]);
}

/** For the completeness test. */
export const __dict = DICT;
