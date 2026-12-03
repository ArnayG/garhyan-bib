"use client";
/** Renders a project's sources with citeproc whenever the style, language or sources change. */
import { useEffect, useRef, useState } from "react";
import { CiteEngine } from "./cite/engine";
import type { CslItem } from "./types";

export type RenderedEntry = { id: string; html: string; text: string };
export type Rendered = ReturnType<CiteEngine["bibliography"]>;

export function useEngine(styleId: string | undefined, locale: string | undefined, items: CslItem[]) {
  const [engine, setEngine] = useState<CiteEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [bib, setBib] = useState<Rendered | null>(null);
  const key = `${styleId}|${locale}`;
  const current = useRef(key);

  useEffect(() => {
    if (!styleId) return;
    current.current = key;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    CiteEngine.create(styleId, locale || undefined)
      .then((e) => {
        if (current.current !== key) return;
        setEngine(e);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (current.current !== key) return;
        setError(err instanceof Error ? err.message : "Couldn't load that style.");
        setLoading(false);
      });
  }, [key, styleId, locale]);

  useEffect(() => {
    if (!engine) return;
    try {
      engine.setItems(items);
      const b = engine.bibliography();
      if (b.errors?.length) console.warn("[bib] couldn't format " + JSON.stringify(b.errors));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBib(b);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't format these sources.");
    }
  }, [engine, items]);

  return { engine, bib, error, loading };
}
