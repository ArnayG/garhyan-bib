"use client";
/**
 * Optional accounts. Signed out, everything stays in this browser. Signed in,
 * the library is merged with the account's copy and kept in sync, so the same
 * projects show up on every device.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Library } from "./store";
import { isLibrary, type Library as SyncLibrary } from "./sync";

type SyncStatus = "off" | "syncing" | "synced" | "error";

const JSON_HEADERS = { "Content-Type": "application/json" };

async function post(body: Record<string, string>) {
  const r = await fetch("/api/auth", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
  let data: { user?: { username: string }; error?: string; ok?: boolean } = {};
  try {
    data = await r.json();
  } catch {}
  if (!r.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
  return data;
}

export function useAccount(lib: Library) {
  const [configured, setConfigured] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  const [profile, setProfile] = useState<{ google: boolean; hasPassword: boolean; email?: string }>({ google: false, hasPassword: true });
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState<SyncStatus>("off");
  const lastSent = useRef<string>("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const libRef = useRef(lib);
  useEffect(() => {
    libRef.current = lib;
  });

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then((d) => {
        setConfigured(!!d.configured);
        setGoogle(!!d.google);
        setUsername(d.user?.username ?? null);
        if (d.user) setProfile({ google: !!d.user.google, hasPassword: !!d.user.hasPassword, email: d.user.email });
      })
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);

  /** Runs a library request and merges the account's copy it returns. A 401 means the session ended. */
  const exchange = useCallback(async (request: () => Promise<Response>, onLibrary?: (library: SyncLibrary) => void) => {
    setStatus("syncing");
    try {
      const r = await request();
      if (r.status === 401) {
        setUsername(null);
        setStatus("off");
        return;
      }
      const d = await r.json();
      if (!r.ok || !isLibrary(d.library)) throw new Error(d.error);
      onLibrary?.(d.library);
      libRef.current.applyLibrary(d.library);
      setStatus("synced");
    } catch {
      setStatus("error");
    }
  }, []);

  const push = useCallback(
    (library: SyncLibrary) => {
      const body = JSON.stringify({ library });
      return exchange(
        () => fetch("/api/library", { method: "PUT", headers: JSON_HEADERS, body }),
        (saved) => (lastSent.current = JSON.stringify({ library: saved })),
      );
    },
    [exchange],
  );

  const pull = useCallback(() => exchange(() => fetch("/api/library")), [exchange]);

  // On sign-in (or page load while signed in): pull, then push the merged result.
  useEffect(() => {
    if (!username || !lib.ready) return;
    let alive = true;
    (async () => {
      await pull();
      if (alive && libRef.current.library) await push(libRef.current.library);
    })();
    const onFocus = () => document.visibilityState === "visible" && pull();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [username, lib.ready, pull, push]);

  // Push local changes shortly after they happen. Serialized only while signed in.
  const serialized = useMemo(() => (username && lib.library ? JSON.stringify({ library: lib.library }) : ""), [username, lib.library]);
  useEffect(() => {
    if (!serialized || serialized === lastSent.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (libRef.current.library) push(libRef.current.library);
    }, 1200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [serialized, push]);

  // Try to save before the tab closes.
  useEffect(() => {
    if (!username) return;
    const flush = () => {
      if (!libRef.current.library) return;
      const body = JSON.stringify({ library: libRef.current.library });
      if (body !== lastSent.current) fetch("/api/library", { method: "PUT", headers: JSON_HEADERS, body, keepalive: body.length < 60000 }).catch(() => {});
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [username]);

  return {
    configured,
    /** "Sign in with Google" is set up on this server. */
    google,
    /** How the signed-in account signs in. */
    profile,
    signInWithGoogle: () => {
      // Save first: the page is about to leave for Google.
      if (username && libRef.current.library) push(libRef.current.library);
      window.location.assign("/api/auth/google");
    },
    checked,
    username,
    status,
    signup: async (u: string, p: string) => setUsername((await post({ action: "signup", username: u, password: p })).user!.username),
    login: async (u: string, p: string) => setUsername((await post({ action: "login", username: u, password: p })).user!.username),
    logout: async () => {
      if (timer.current) clearTimeout(timer.current);
      if (libRef.current.library) await push(libRef.current.library);
      await post({ action: "logout" });
      setUsername(null);
      setStatus("off");
      lastSent.current = "";
    },
    changePassword: async (current: string, next: string) => {
      await post({ action: "password", password: current, newPassword: next });
      setProfile((p) => ({ ...p, hasPassword: true }));
    },
    deleteAccount: async (password: string, confirm = "") => {
      await post({ action: "delete", password, confirm });
      setUsername(null);
      setStatus("off");
    },
  };
}

export type Account = ReturnType<typeof useAccount>;
