"use client";
/** State and browser plumbing for the main page, kept out of App so it reads as layout. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DEFAULT_PAPER, type PaperSettings } from "../ExportPreview";

/** True while the media query matches (false during SSR and the first render). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handlers = Record<string, (...args: any[]) => any>;

/**
 * Returns an object with the same functions that never changes identity: each call
 * goes to the latest render's version. For handlers that feed effects or memoized children.
 */
export function useStableHandlers<T extends Handlers>(handlers: T): T {
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  const [stable] = useState(() => {
    const out: Handlers = {};
    for (const k of Object.keys(handlers)) out[k] = (...args) => latest.current[k](...args);
    return out as T;
  });
  return stable;
}

export type Toast = { msg: string; undo?: () => void } | null;

/** A short message at the bottom of the page; one with an Undo button stays longer. */
export function useToast() {
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string, undo?: () => void) => {
    setToast({ msg, undo });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), undo ? 7000 : 2600);
  }, []);
  const hideToast = useCallback(() => setToast(null), []);
  return { toast, showToast, hideToast };
}

/** Paper settings for exports, remembered in this browser. */
export function usePaper() {
  const [paper, setPaperState] = useState<PaperSettings>(DEFAULT_PAPER);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("bib:paper") ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after mount (localStorage isn't available during SSR)
      if (v && typeof v.font === "string") setPaperState({ ...DEFAULT_PAPER, ...v });
    } catch {}
  }, []);
  const setPaper = useCallback((p: PaperSettings) => {
    setPaperState(p);
    try {
      localStorage.setItem("bib:paper", JSON.stringify(p));
    } catch {}
  }, []);
  return [paper, setPaper] as const;
}

/** Which folders are open in the projects menu, remembered in this browser. */
export function useOpenFolders() {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try {
      const raw = localStorage.getItem("bib:open-folders");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after mount
      if (raw) setOpen(new Set(JSON.parse(raw) as string[]));
    } catch {}
  }, []);
  const toggle = useCallback(
    (path: string) =>
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        try {
          localStorage.setItem("bib:open-folders", JSON.stringify([...next]));
        } catch {}
        return next;
      }),
    [],
  );
  return [open, toggle] as const;
}

/** Files dropped anywhere on the page. Returns whether files are being dragged over it. */
export function useFileDrop(onFiles: (files: File[]) => void): boolean {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; depth++; setDragging(true); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      onFiles(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [onFiles]);
  return dragging;
}

/** Back from "Sign in with Google": says how it went and tidies the URL. */
export function useSignInResult(showToast: (msg: string) => void, t: (en: string) => string) {
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const err = q.get("auth_error");
    if (!err && !q.has("signed_in")) return;
    const why: Record<string, string> = {
      cancelled: t("Google sign-in was cancelled."),
      expired: t("That sign-in link expired. Try again."),
      state: t("Sign-in didn't finish in this browser. Try again."),
      busy: t("Too many sign-in attempts. Wait a few minutes."),
      unavailable: t("Google sign-in isn't available right now."),
    };
    const timer = setTimeout(() => {
      showToast(err ? why[err] ?? t("Google sign-in failed. Try again.") : t("Signed in with Google. Your projects are synced."));
      q.delete("auth_error");
      q.delete("signed_in");
      const rest = q.toString();
      history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
    }, 0);
    return () => clearTimeout(timer);
  }, [showToast, t]);
}
