"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AccountDialog from "./AccountDialog";
import CiteTabs, { MODES, type CiteMode } from "./CiteTabs";
import Editor from "./Editor";
import Entry from "./Entry";
import ExportPreview, { DEFAULT_PAPER, withPaper, type PaperSettings } from "./ExportPreview";
import EmojiDialog from "./EmojiDialog";
import FolderDialog from "./FolderDialog";
import ImportDialog from "./ImportDialog";
import ScanDialog, { canScan } from "./ScanDialog";
import StylePicker from "./StylePicker";
import LangSwitch from "./LangSwitch";
import ThemeToggle from "./ThemeToggle";
import { copyRich, copyText } from "@/lib/clipboard";
import { PREFORMATTED_KEY, TYPES, typeDefFor } from "@/lib/fields";
import { uid, useLibrary } from "@/lib/store";
import { itemWarnings } from "@/lib/text/clean";
import { findDuplicate } from "@/lib/text/dedupe";
import { detectIdentifier } from "@/lib/text/identifiers";
import { formatName } from "@/lib/text/names";
import { allFolders, folderTree, type FolderNode } from "@/lib/folders";
import { backupJson, linkToProject, parseBackup, projectToLink, type Transferred } from "@/lib/transfer";
import type { CslItem, IdentifierKind, LookupResponse, Source } from "@/lib/types";
import { translate, useLang } from "@/lib/i18n";
import { useAccount } from "@/lib/useAccount";
import { useEngine } from "@/lib/useEngine";

const KIND_LABEL: Record<IdentifierKind, string> = {
  doi: "DOI", isbn: "ISBN", pmid: "PubMed ID", pmcid: "PubMed Central ID", arxiv: "arXiv ID",
  url: "Link", issn: "ISSN", search: "Search",
};

type Toast = { msg: string; undo?: () => void } | null;
type Results = { query: string; items: CslItem[]; providers: string[] } | null;

/** True on phone-width screens (for shorter placeholder text). */
function useNarrow(query = "(max-width: 560px)"): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return narrow;
}

function year(item: CslItem): string {
  const y = item.issued?.["date-parts"]?.[0]?.[0];
  return y ? String(y) : "";
}

function authorsLine(item: CslItem): string {
  const names = (item.author ?? item.editor ?? []).map((n) => formatName(n)).filter(Boolean);
  if (names.length > 3) return `${names.slice(0, 3).join(", ")} et al.`;
  return names.join(", ");
}

async function lookup(q: string): Promise<LookupResponse> {
  try {
    const r = await fetch(`/api/lookup?q=${encodeURIComponent(q)}`);
    const data = (await r.json()) as LookupResponse;
    return data;
  } catch {
    return { kind: "search", items: [], error: "Couldn't reach the lookup service. Check your connection and try again." };
  }
}

async function download(data: Blob | string, filename: string, mime: string) {
  const blob = typeof data === "string" ? new Blob([data], { type: mime }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeName(s: string) {
  return s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "bibliography";
}

export default function App() {
  const lang = useLang();
  // Same as useT(), but stable per language so it can sit in hook dependency lists.
  const t = useCallback((en: string, vars?: Record<string, string | number>) => translate(lang, en, vars), [lang]);
  const lib = useLibrary();
  /** The starter project's built-in name shows in the chosen language; names people type are left alone. */
  const pname = (name: string) => (name === "My bibliography" ? t("My bibliography") : name);
  const account = useAccount(lib);
  const [accountOpen, setAccountOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [sel, setSel] = useState<{ pid: string; ids: string[]; last?: string }>({ pid: "", ids: [] });
  const [paper, setPaperState] = useState<PaperSettings>(DEFAULT_PAPER);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("bib:paper") ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after mount (localStorage isn't available during SSR)
      if (v && typeof v.font === "string") setPaperState({ ...DEFAULT_PAPER, ...v });
    } catch {}
  }, []);
  const setPaper = (p: PaperSettings) => {
    setPaperState(p);
    try {
      localStorage.setItem("bib:paper", JSON.stringify(p));
    } catch {}
  };
  const project = lib.project;
  const items = useMemo(() => project?.sources.map((s) => s.csl) ?? [], [project?.sources]);
  const { engine, bib, error: engineError, loading } = useEngine(project?.styleId, project?.locale, items);

  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [results, setResults] = useState<Results>(null);
  const [editing, setEditing] = useState<{ item: CslItem; isNew: boolean; initialKey?: string } | null>(null);
  const [mode, setMode] = useState<CiteMode>("auto");
  const modeInfo = MODES.find((m) => m.mode === mode) ?? MODES[0];
  const narrow = useNarrow();
  // The smallest phones get the shortest placeholder so it fits on one line.
  const tiny = useNarrow("(max-width: 380px)");
  const [picker, setPicker] = useState(false);
  const [importing, setImporting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanOk, setScanOk] = useState(false);
  useEffect(() => {
    // Only phones and tablets: holding a book up to a laptop webcam is awkward.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setScanOk(canScan() && matchMedia("(pointer: coarse)").matches);
  }, []);
  const [menu, setMenu] = useState<"project" | "export" | "move" | null>(null);
  const [intext, setIntext] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [incoming, setIncoming] = useState<Transferred | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  /** Folder dialog: put the current project in a folder, or rename a folder. */
  const [folderEdit, setFolderEdit] = useState<{ kind: "project" } | { kind: "folder"; path: string } | null>(null);
  const [openFolders, setOpenFolders] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try {
      const raw = localStorage.getItem("bib:open-folders");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setOpenFolders(new Set(JSON.parse(raw) as string[]));
    } catch {}
  }, []);
  const toggleFolder = (path: string) =>
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      try {
        localStorage.setItem("bib:open-folders", JSON.stringify([...next]));
      } catch {}
      return next;
    });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [canPaste, setCanPaste] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature check after mount
    setCanPaste(typeof navigator !== "undefined" && !!navigator.clipboard?.readText);
  }, []);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, undo?: () => void) => {
    setToast({ msg, undo });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), undo ? 7000 : 2600);
  }, []);

  // Back from "Sign in with Google".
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

  // Drop PDFs or reference files anywhere on the page.
  const filesRef = useRef<(f: File[]) => void>(() => {});
  useEffect(() => {
    filesRef.current = (f) => void handleFiles(f);
  });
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
      filesRef.current(Array.from(e.dataTransfer?.files ?? []));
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
  }, []);

  // A project shared through a transfer link.
  useEffect(() => {
    if (!location.hash.includes("p=")) return;
    linkToProject(location.hash).then((p) => {
      if (p) setIncoming(p);
      history.replaceState(null, "", location.pathname + location.search);
    });
  }, []);

  const undoRef = useRef(() => {});
  const redoRef = useRef(() => {});
  useEffect(() => {
    undoRef.current = () => { if (lib.canUndo) { lib.undo(); showToast(t("Undone.")); } };
    redoRef.current = () => { if (lib.canRedo) { lib.redo(); showToast(t("Redone.")); } };
  });

  // "/" focuses the add bar, like most search boxes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !el.isContentEditable) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === "Escape") setMenu(null);
      // Ctrl/Cmd+Z undoes the last change to the library; text fields keep their own undo.
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !typing && !document.querySelector(".overlay")) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) { e.preventDefault(); undoRef.current(); }
        else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redoRef.current(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".menu-wrap")) setMenu(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  const highlight = useCallback((id: string) => {
    setFresh(id);
    setTimeout(() => document.getElementById(`e-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    setTimeout(() => setFresh((f) => (f === id ? null : f)), 2400);
  }, []);

  const addOne = useCallback(
    (item: CslItem, origin: Source["origin"]) => {
      const dup = findDuplicate(item, items);
      if (dup) {
        showToast(t("That source is already in this bibliography."));
        highlight(dup);
        return null;
      }
      const [id] = lib.addItems([item], origin);
      highlight(id);
      return id;
    },
    [items, lib, showToast, highlight, t],
  );

  async function runBatch(lines: string[]) {
    let added = 0;
    const failed: string[] = [];
    const queue = lines.slice();
    const found: CslItem[] = [];
    let done = 0;
    setProgress(t("Looking up {done} of {total}…", { done: 0, total: lines.length }));
    const worker = async () => {
      while (queue.length) {
        const line = queue.shift()!;
        const res = await lookup(line);
        done++;
        setProgress(t("Looking up {done} of {total}…", { done, total: lines.length }));
        if (res.items?.length && res.kind !== "search") found.push(res.items[0]);
        else if (res.items?.length && res.kind === "search") found.push(res.items[0]);
        else failed.push(line);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const fresh: CslItem[] = [];
    for (const it of found) if (!findDuplicate(it, [...items, ...fresh])) fresh.push(it);
    if (fresh.length) {
      lib.addItems(fresh, "import");
      added = fresh.length;
    }
    setProgress(null);
    return { added, failed };
  }

  function openType(key: string) {
    const q = query.trim();
    const ty = TYPES.find((x) => x.key === key);
    // Carry a typed title (not a link or ID) into the form.
    const title = q && !q.includes("\n") && detectIdentifier(q).kind === "search" ? q : undefined;
    const item: CslItem = key === PREFORMATTED_KEY ? { id: uid(), type: "document", _preformatted: q } : { id: uid(), type: ty?.type ?? "webpage", ...(title ? { title } : {}) };
    setResults(null);
    setEditing({ item, isNew: true, initialKey: key });
  }

  const closeScan = useCallback(() => setScanning(false), []);
  const submitRef = useRef(submit);
  submitRef.current = submit;
  const onScanned = useCallback((isbn: string) => {
    setScanning(false);
    setQuery(isbn);
    void submitRef.current(isbn);
  }, []);

  /** One in-text citation (or footnote) covering every selected source, e.g. (Doe, 2020; Roe, 2021). */
  async function copyCombined() {
    if (!engine || !project) return;
    const ids = project.sources.filter((x) => selected.has(x.id)).map((x) => ({ id: x.id }));
    try {
      const c = engine.citation(ids, engine.info.class === "note" ? "note" : "parenthetical");
      const ok = await copyRich(c.html, c.text);
      showToast(ok ? t("Copied {text}", { text: c.text }) : t("Couldn't copy."));
    } catch {
      showToast(t("Couldn't make that citation."));
    }
  }

  /** One level of the project menu: projects, then folders that open in place. */
  function renderFolder(node: FolderNode, depth: number): React.ReactNode {
    const cur = project?.folder ?? "";
    const pad = { paddingLeft: 10 + depth * 16 };
    return (
      <>
        {node.projects.map((p) => (
          <button
            key={p.id}
            type="button"
            role="menuitem"
            className={p.id === project?.id ? "current" : ""}
            style={pad}
            onClick={() => {
              lib.selectProject(p.id);
              setMenu(null);
              setResults(null);
              setIntext(null);
            }}
          >
            {p.emoji && <span className="p-emoji" aria-hidden>{p.emoji}</span>}{pname(p.name)} <span style={{ color: "var(--faint)" }}>· {p.sources.length}</span>
          </button>
        ))}
        {node.folders.map((f) => {
          // The folder holding the open project is always shown open.
          const open = openFolders.has(f.path) || cur === f.path || cur.startsWith(f.path + "/");
          return (
            <div key={f.path} className="folder-row-wrap">
              <div className="folder-row">
                <button type="button" className="folder-toggle" aria-expanded={open} style={pad} onClick={() => toggleFolder(f.path)}>
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden className={open ? "open" : ""}><path d="m9 6 6 6-6 6" /></svg>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                  <span className="fname">{f.name}</span> <span style={{ color: "var(--faint)" }}>· {f.count}</span>
                </button>
                <button type="button" className="folder-rename" aria-label={t("Rename folder {path}", { path: f.path })} title={t("Rename folder")} onClick={() => { setFolderEdit({ kind: "folder", path: f.path }); setMenu(null); }}>
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
                </button>
              </div>
              {open && renderFolder(f, depth + 1)}
            </div>
          );
        })}
      </>
    );
  }

  async function submit(override?: string) {
    const q = (override ?? query).trim();
    if (!q || busy) return;
    setNotice(null);
    setResults(null);
    const lines = q.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (mode === "preformatted") {
      const ids = lib.addItems(lines.map((line) => ({ id: uid(), type: "document", _preformatted: line }) as CslItem), "manual");
      setQuery("");
      if (ids.length) highlight(ids[ids.length - 1]);
      setNotice({ text: ids.length === 1 ? t("Added 1 pre-formatted citation. They're kept exactly as typed.") : t("Added {n} pre-formatted citations. They're kept exactly as typed.", { n: ids.length }) });
      return;
    }
    setBusy(true);
    try {
      if (lines.length > 1) {
        const { added, failed } = await runBatch(lines);
        setQuery("");
        setNotice(
          failed.length
            ? { text: t("Added {added}. Couldn't find {failed}: {list}", { added, failed: failed.length, list: failed.slice(0, 3).join(", ") + (failed.length > 3 ? "…" : "") }), error: true }
            : { text: added === 1 ? t("Added 1 source.") : t("Added {n} sources.", { n: added }) },
        );
        return;
      }
      const res = await lookup(q);
      if (res.error && !res.items?.length) {
        setNotice({ text: t(res.error), error: true });
        return;
      }
      if (res.kind === "search") {
        if (!res.items.length) setNotice({ text: t("Nothing found. Try the exact title, or a link, DOI or ISBN.") });
        else {
          // On the Book or Journal tab, show that kind of source first.
          const prefer = modeInfo.prefer;
          const items = prefer ? [...res.items].sort((a, b) => Number(!prefer.includes(String(a.type))) - Number(!prefer.includes(String(b.type)))) : res.items;
          setResults({ query: q, items, providers: res.providers ?? [] });
        }
        return;
      }
      if (!res.items.length) {
        setNotice({ text: res.warnings?.[0] ? t(res.warnings[0]) : t("Couldn't find that. You can enter it by hand."), error: true });
        return;
      }
      const id = addOne(res.items[0], res.kind);
      if (id) {
        setQuery("");
        if (res.warnings?.length) setNotice({ text: res.warnings.map((w) => t(w)).join(" ") });
      }
    } finally {
      setBusy(false);
    }
  }

  /** PDFs are read in the browser for a DOI, arXiv id, ISBN or title; reference files are imported. */
  /** Starts loading the citation engine as soon as someone is about to add a source. */
  function warmEngine() {
    void import("@/lib/cite/engine");
  }

  async function handleFiles(files: File[]) {
    warmEngine();
    if (!files.length || busy) return;
    const pdfs = files.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    const others = files.filter((f) => !pdfs.includes(f));
    for (const f of others) {
      if (f.size > 5_000_000) { setNotice({ text: t("{name} is too big to import.", { name: f.name }), error: true }); continue; }
      const err = await doImport(await f.text());
      if (err) setNotice({ text: `${f.name}: ${err}`, error: true });
    }
    if (!pdfs.length) return;
    setMode("auto");
    setBusy(true);
    setNotice(null);
    setResults(null);
    setProgress(pdfs.length > 1 ? t("Reading {n} PDFs…", { n: pdfs.length }) : t("Reading the PDF…"));
    const { readPdf } = await import("@/lib/pdf");
    const found: { name: string; q: string | null; title?: string }[] = [];
    for (const f of pdfs) {
      try {
        const r = await readPdf(f);
        const q = r.doi ?? (r.arxiv ? `arXiv:${r.arxiv}` : r.isbn ?? null);
        const fromName = f.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
        found.push({ name: f.name, q, title: r.title ?? (fromName.split(" ").length >= 3 ? fromName : undefined) });
      } catch {
        found.push({ name: f.name, q: null });
      }
    }
    setProgress(null);
    setBusy(false);
    if (found.length === 1) {
      const one = found[0];
      if (one.q || one.title) {
        setQuery(one.q ?? one.title!);
        await submit(one.q ?? one.title!);
        if (!one.q) setNotice({ text: t("No DOI in {name}, so we searched its title. Pick the right match.", { name: one.name }) });
      } else {
        setNotice({ text: t("Couldn't find a DOI or title in {name}. Enter it by hand instead.", { name: one.name }), error: true });
        openType("article-journal");
      }
      return;
    }
    const lines = found.map((x) => x.q ?? x.title).filter((x): x is string => !!x);
    const missing = found.filter((x) => !x.q && !x.title).map((x) => x.name);
    setBusy(true);
    try {
      const { added, failed } = await runBatch(lines);
      const unknown = [...missing, ...failed];
      setNotice({ text: t("Added {added} of {n} PDFs.", { added, n: pdfs.length }) + (unknown.length ? " " + t("Couldn't identify: {list}.", { list: unknown.slice(0, 3).join(", ") }) : ""), error: !!unknown.length });
    } finally {
      setBusy(false);
    }
  }

  async function doImport(text: string): Promise<string | null> {
    const backup = parseBackup(text);
    if (backup) {
      restoreBackup(backup);
      showToast(backup.length === 1 ? t("Restored 1 project.") : t("Restored {n} projects.", { n: backup.length }));
      setImporting(false);
      return null;
    }
    const { importText } = await import("@/lib/formats/import");
    const res = await importText(text);
    let added = 0;
    const fresh: CslItem[] = [];
    for (const it of res.items) if (!findDuplicate(it, [...items, ...fresh])) fresh.push(it);
    if (fresh.length) {
      lib.addItems(fresh, "import");
      added += fresh.length;
    }
    if (res.identifiers.length) {
      const b = await runBatch(res.identifiers);
      added += b.added;
      if (b.failed.length) res.errors.push(t("Couldn't find {n} of the links or IDs.", { n: b.failed.length }));
    }
    if (!added && !res.errors.length) return t("Nothing to import was found in that text.");
    if (!added) return res.errors.slice(0, 3).map((e) => t(e)).join(" ");
    setImporting(false);
    const skipped = res.errors.length;
    showToast(
      skipped
        ? added === 1 ? t("Imported 1 source ({skipped} skipped).", { skipped }) : t("Imported {n} sources ({skipped} skipped).", { n: added, skipped })
        : added === 1 ? t("Imported 1 source.") : t("Imported {n} sources.", { n: added }),
    );
    return null;
  }

  function restoreBackup(projects: { name: string; styleId: string; locale: string; sources: Source[] }[]) {
    lib.importProjects(projects);
  }

  // Heading per manual: APA bold and centered; MLA, Chicago, Turabian centered and plain; numeric styles plain.
  const rendered = useMemo(() => {
    if (!bib || !project) return bib;
    const id = project.styleId;
    const titleStyle = /^apa/.test(id)
      ? { bold: true, align: "center" as const }
      : /^(modern-language|chicago|turabian)/.test(id)
        ? { bold: false, align: "center" as const }
        : { bold: false, align: "center" as const };
    return { ...bib, titleStyle };
  }, [bib, project]);
  const entries = rendered?.entries ?? [];
  const selected = new Set(project && sel.pid === project.id ? sel.ids.filter((id) => project.sources.some((s) => s.id === id)) : []);
  // Copy and export act on the selection when there is one.
  const scoped = rendered && selected.size ? { ...rendered, entries: rendered.entries.filter((e) => selected.has(e.id)) } : rendered;
  const exportBib = scoped ? withPaper(scoped, paper) : scoped;
  const exportItems = selected.size ? items.filter((it) => selected.has(it.id)) : items;
  const numeric = !!rendered?.format.secondFieldAlign;
  const styleLabel = engine?.info.title ?? project?.styleId ?? "";

  async function copyAll(): Promise<boolean> {
    if (!exportBib || !exportBib.entries.length) return false;
    const { bibliographyClipboardHtml, bibliographyPlainText } = await import("@/lib/formats/export");
    const ok = await copyRich(bibliographyClipboardHtml(exportBib, { includeTitle: true }), bibliographyPlainText(exportBib));
    showToast(ok ? t("Copied. Paste it into your document.") : t("Couldn't copy. Try a download instead."));
    return ok;
  }

  async function exportAs(kind: string) {
    setMenu(null);
    if (!project) return;
    const name = safeName(project.name);
    const f = await import("@/lib/formats/export");
    try {
      switch (kind) {
        case "docx":
          if (exportBib) await download(await f.exportDocx(exportBib), `${name}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
          break;
        case "rtf":
          if (exportBib) await download(f.exportRtf(exportBib), `${name}.rtf`, "application/rtf");
          break;
        case "html":
          if (exportBib) await download(f.exportHtml(exportBib), `${name}.html`, "text/html");
          break;
        case "txt":
          if (exportBib) await download(f.bibliographyPlainText(exportBib), `${name}.txt`, "text/plain");
          break;
        case "bibtex":
          await download(f.exportBibtex(exportItems), `${name}.bib`, "application/x-bibtex");
          break;
        case "biblatex":
          await download(f.exportBiblatex(exportItems), `${name}.bib`, "application/x-bibtex");
          break;
        case "ris":
          await download(f.exportRis(exportItems), `${name}.ris`, "application/x-research-info-systems");
          break;
        case "csl":
          await download(f.exportCslJson(exportItems), `${name}.json`, "application/json");
          break;
        case "gdocs":
          await copyAll();
          window.open("https://docs.new", "_blank", "noopener");
          break;
        case "pdf":
          setPreview(false);
          setTimeout(() => window.print(), 50);
          break;
      }
    } catch {
      showToast(t("Export failed. Try another format."));
    }
  }

  function remove(ids: string[]) {
    if (!project) return;
    const removed = project.sources.filter((s) => ids.includes(s.id));
    lib.removeItems(ids);
    if (intext && ids.includes(intext)) setIntext(null);
    showToast(ids.length === 1 ? t("Source deleted.") : t("{n} sources deleted.", { n: ids.length }), () => lib.restoreItems(removed));
  }

  if (!lib.ready || !project) {
    return <div className="app" />;
  }

  const detected = query.trim() && !query.includes("\n") ? detectIdentifier(query) : null;
  const lineCount = query.split(/\n+/).filter((s) => s.trim()).length;
  const sourceById = new Map(project.sources.map((s) => [s.id, s]));
  const shownSet = new Set(entries.map((e) => e.id));
  const orderIds = [...entries.map((e) => e.id), ...project.sources.filter((s) => !shownSet.has(s.id)).map((s) => s.id)];
  const allSelected = orderIds.length > 0 && orderIds.every((id) => selected.has(id));
  const position = new Map(project.sources.map((s, i) => [s.id, i]));
  const toggleSelect = (id: string, on: boolean, shift: boolean) => {
    const cur = new Set(selected);
    if (shift && sel.last && sel.pid === project.id) {
      // Shift-click selects the whole range, like a file list.
      const a = orderIds.indexOf(sel.last);
      const b = orderIds.indexOf(id);
      if (a >= 0 && b >= 0) for (const x of orderIds.slice(Math.min(a, b), Math.max(a, b) + 1)) on ? cur.add(x) : cur.delete(x);
    } else if (on) cur.add(id);
    else cur.delete(id);
    setSel({ pid: project.id, ids: [...cur], last: id });
  };
  function moveSelected(targetId: string | null, name: string) {
    if (!project) return;
    const ids = [...selected];
    lib.transferItems(ids, targetId ?? { newName: name });
    setMenu(null);
    setSel({ pid: project.id, ids: [] });
    showToast(ids.length === 1 ? t("Moved 1 source to {name}.", { name }) : t("Moved {n} sources to {name}.", { n: ids.length, name }));
  }
  const shownIds = new Set(entries.map((e) => e.id));
  const omitted = rendered ? project.sources.filter((s) => !shownIds.has(s.id)) : [];

  return (
    <div className="app">
      <header className="top">
        <Link className="brand" href="/">Bib</Link>
        <span className="spacer" />
        {account.configured && (
          <button type="button" className="link-btn" onClick={() => setAccountOpen(true)}>
            {account.username ? account.username : t("Sign in")}
          </button>
        )}
        <div className="menu-wrap">
          <button type="button" className="picker" aria-haspopup="menu" aria-expanded={menu === "project"} onClick={() => setMenu(menu === "project" ? null : "project")}>
            <span className="value">{project.emoji && <span className="p-emoji" aria-hidden>{project.emoji}</span>}{pname(project.name)}</span>
            <span className="caret">▼</span>
          </button>
          {menu === "project" && (
            <div className="menu projects-menu" role="menu">
              <div className="menu-label">{t("Projects")}</div>
              {renderFolder(folderTree(lib.projects), 0)}
              <hr />
              <button type="button" role="menuitem" onClick={() => { lib.createProject(t("Bibliography {n}", { n: lib.projects.length + 1 })); setMenu(null); setResults(null); }}>{t("New project")}</button>
              <button type="button" role="menuitem" onClick={() => { setRenaming(true); setMenu(null); }}>{t("Rename")}</button>
              <button type="button" role="menuitem" onClick={() => { lib.duplicateProject(); setMenu(null); }}>{t("Duplicate")}</button>
              <button type="button" role="menuitem" onClick={() => { setEmojiOpen(true); setMenu(null); }}>{project.emoji ? t("Change emoji") : t("Add an emoji")}</button>
              <button type="button" role="menuitem" onClick={() => { setFolderEdit({ kind: "project" }); setMenu(null); }}>{project.folder ? t("Move to another folder") : t("Put in a folder")}</button>
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  setMenu(null);
                  const link = await projectToLink(project);
                  const ok = await copyText(link);
                  showToast(ok ? t("Link copied. Open it on another device to add this project there.") : t("Couldn't copy the link."));
                }}
              >
                {t("Copy link to move or share")}
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenu(null); download(backupJson(lib.projects), "bib-backup.json", "application/json"); }}>
                {t("Back up all projects")}
              </button>
              <hr />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  const p = project;
                  lib.deleteProject(p.id);
                  showToast(t("Deleted “{name}”.", { name: p.name }), () => restoreBackup([p]));
                }}
              >
                {t("Delete project")}
              </button>
            </div>
          )}
        </div>
      </header>

      <main>
        {renaming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = (new FormData(e.currentTarget).get("name") as string).trim();
              if (v) lib.renameProject(v);
              setRenaming(false);
            }}
          >
            <input
              name="name"
              autoFocus
              defaultValue={pname(project.name)}
              aria-label={t("Project name")}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v) lib.renameProject(v);
                setRenaming(false);
              }}
              onKeyDown={(e) => e.key === "Escape" && setRenaming(false)}
              style={{ width: "100%", border: 0, borderBottom: "1px solid var(--underline)", background: "none", color: "var(--ink)", fontSize: 40, fontWeight: 500, letterSpacing: "-0.02em", outline: "none", padding: 0, lineHeight: 1.1 }}
            />
          </form>
        ) : (
          <div className="title-row">
            <h1 onDoubleClick={() => setRenaming(true)} title={t("Double-click to rename")}>
              {project.emoji && (
                <button type="button" className="title-emoji" aria-label={t("Change emoji")} title={t("Change emoji")} onClick={() => setEmojiOpen(true)}>{project.emoji}</button>
              )}
              {pname(project.name)}
            </h1>
            <button type="button" className="rename-hint" onClick={() => setRenaming(true)}>
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
              <span className="hint-mouse">{t("double-click to rename")}</span>
              <span className="hint-touch">{t("rename")}</span>
            </button>
          </div>
        )}

        <div className="controls">
          <button type="button" className="picker" onClick={() => setPicker(true)} title={t("Citation style: {style}. Change style", { style: styleLabel })}>
            <span className="label">{t("Style")}</span>
            <span className="value">{loading && !engine ? t("Loading…") : styleLabel}</span>
            <span className="caret">▼</span>
          </button>
        </div>

        <div className="add">
          <CiteTabs
            mode={mode}
            onMode={(m) => {
              setMode(m);
              setResults(null);
              setNotice(null);
              inputRef.current?.focus();
            }}
            onPickType={openType}
          />
          <form
            className={`add-row${busy ? " busy" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label htmlFor="q" className="sr-only">{t("Add a source")}</label>
            <textarea
              id="q"
              ref={inputRef}
              onFocus={warmEngine}
              rows={1}
              value={query}
              placeholder={t(tiny ? modeInfo.tiny : narrow ? modeInfo.short : modeInfo.placeholder)}
              onChange={(e) => {
                setQuery(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              autoComplete="off"
              spellCheck={false}
            />
            {canPaste && !query && !busy && (
              <button
                type="button"
                className="icon-btn paste-btn"
                aria-label={t("Paste from clipboard and cite")}
                title={t("Paste and cite")}
                onClick={async () => {
                  try {
                    const clip = (await navigator.clipboard.readText()).trim();
                    if (!clip) return showToast(t("The clipboard is empty."));
                    setQuery(clip);
                    await submit(clip);
                  } catch {
                    showToast(t("Allow clipboard access, or paste with Ctrl+V / ⌘V."));
                  }
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4.5h6v2.5H9zM9 5.5H6.5v15h11v-15H15" /></svg>
              </button>
            )}
            <button type="submit" className="btn primary" disabled={busy || !query.trim()}>
              {busy ? <span className="spin" aria-label={t("Looking up")} /> : t("Cite")}
            </button>
          </form>
          <div className="add-meta">
            {progress ? (
              <span>{progress}</span>
            ) : mode === "preformatted" ? (
              <span>{lineCount > 1 ? t("{n} citations, kept exactly as typed", { n: lineCount }) : t("Kept exactly as typed. Italics can be added in Edit")}</span>
            ) : lineCount > 1 ? (
              <span className="detected">{t("{n} lines: each will be looked up", { n: lineCount })}</span>
            ) : detected ? (
              <span className="detected">{detected.kind !== "search" ? t("{kind} detected", { kind: t(KIND_LABEL[detected.kind]) }) : t(KIND_LABEL[detected.kind])}</span>
            ) : (
              <span className="kbd-hint">{t("Shift+Enter for several at once")}</span>
            )}
            <span className="spacer" />
            <button type="button" className="link-btn" onClick={() => openType(modeInfo.manualKey)} title={t("Enter manually")}>
              {narrow ? t("Manual") : t("Enter manually")}
            </button>
            {scanOk && mode !== "preformatted" && (
              <button type="button" className="link-btn" onClick={() => setScanning(true)} title={t("Scan a book's barcode")} data-scan>{narrow ? t("Scan") : t("Scan book")}</button>
            )}
            <button type="button" className="link-btn" onClick={() => fileRef.current?.click()} title={t("Upload PDF")}>{narrow ? "PDF" : t("Upload PDF")}</button>
            <button type="button" className="link-btn" onClick={() => setImporting(true)}>{t("Import")}</button>
            <input
              ref={fileRef}
              type="file"
              hidden
              multiple
              accept=".pdf,application/pdf,.bib,.ris,.json,.nbib,.txt,.enw"
              onChange={(e) => {
                const f = Array.from(e.target.files ?? []);
                e.target.value = "";
                void handleFiles(f);
              }}
            />
          </div>

          {notice && <div className={`notice${notice.error ? " error" : ""}`} role="status">{notice.text}</div>}

          {results && (
            <div className="results">
              <div className="results-head">
                <span>{t("Choose a source")}</span>
                <button type="button" className="link-btn" onClick={() => setResults(null)}>{t("Close")}</button>
              </div>
              {results.items.map((it, i) => (
                <button
                  key={it.id ?? i}
                  type="button"
                  className="result"
                  onClick={() => {
                    const id = addOne(it, "search");
                    if (id) {
                      setResults(null);
                      setQuery("");
                    }
                  }}
                >
                  <div className="r-title">{it.title ?? t("Untitled")}</div>
                  <div className="r-meta">
                    <span className="r-kind">{t(typeDefFor(it).label)}</span>
                    {[authorsLine(it), year(it), it["container-title"] ?? it.publisher].filter(Boolean).join(" · ")}
                    {results.providers[i] ? <span style={{ opacity: 0.75 }}> · {results.providers[i]}</span> : null}
                  </div>
                </button>
              ))}
              <button
                type="button"
                className="result"
                onClick={() => {
                  setEditing({ item: { id: uid(), type: "book", title: results.query }, isNew: true });
                  setResults(null);
                }}
              >
                <div className="r-meta">{t("Not here? Enter it manually.")}</div>
              </button>
            </div>
          )}
        </div>

        <section aria-labelledby="bib-title">
          <div className={`bib-head${selected.size ? " selecting" : ""}`}>
            {project.sources.length > 0 && (
              <input
                type="checkbox"
                className="pick"
                aria-label={allSelected ? t("Clear selection") : t("Select all sources")}
                title={allSelected ? t("Clear selection") : t("Select all")}
                checked={allSelected}
                ref={(el) => {
                  if (el) el.indeterminate = selected.size > 0 && !allSelected;
                }}
                onChange={() => setSel({ pid: project.id, ids: allSelected ? [] : orderIds })}
              />
            )}
            <h2 id="bib-title">
              {rendered?.title ?? t("Bibliography")}
              <span className="count">{project.sources.length}</span>
            </h2>
            {(lib.canUndo || lib.canRedo) && (
              <span className="history-btns">
                <button type="button" className="icon-btn" aria-label={t("Undo")} title={t("Undo (Ctrl+Z)")} disabled={!lib.canUndo} onClick={() => undoRef.current()}>
                  <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
                </button>
                <button type="button" className="icon-btn" aria-label={t("Redo")} title={t("Redo (Ctrl+Shift+Z)")} disabled={!lib.canRedo} onClick={() => redoRef.current()}>
                  <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>
                </button>
              </span>
            )}
            {selected.size > 0 ? (
              <div className="bulk" role="toolbar" aria-label={t("Selected sources")}>
                <span className="n">{t("{n} selected", { n: selected.size })}</span>
                <button type="button" className="btn small" onClick={() => setPreview(true)} disabled={!scoped?.entries.length}>{t("Copy")}</button>
                {selected.size > 1 && (
                  <button type="button" className="btn small" title={t("One in-text citation for all selected sources")} onClick={() => void copyCombined()}>
                    {engine?.info.class === "note" ? t("Footnote") : t("In-text")}
                  </button>
                )}
                <button type="button" className="btn small primary" onClick={() => setPreview(true)} disabled={!scoped?.entries.length}>{t("Export")}</button>
                <div className="menu-wrap">
                  <button type="button" className="btn small" aria-haspopup="menu" aria-expanded={menu === "move"} onClick={() => setMenu(menu === "move" ? null : "move")}>{t("Move to")} ▾</button>
                  {menu === "move" && (
                    <div className="menu" role="menu">
                      <div className="menu-label">{t("Move {n} to", { n: selected.size })}</div>
                      {lib.projects.filter((p) => p.id !== project.id).map((p) => (
                        <button key={p.id} type="button" role="menuitem" onClick={() => moveSelected(p.id, p.name)}>{p.folder && <span style={{ color: "var(--faint)" }}>{p.folder} / </span>}{pname(p.name)} <span style={{ color: "var(--faint)" }}>· {p.sources.length}</span></button>
                      ))}
                      <button type="button" role="menuitem" onClick={() => moveSelected(null, t("Bibliography {n}", { n: lib.projects.length + 1 }))}>{t("New project")}</button>
                    </div>
                  )}
                </div>
                <button type="button" className="btn small" onClick={() => { remove([...selected]); setSel({ pid: project.id, ids: [] }); }}>{t("Delete")}</button>
                <button type="button" className="link-btn" onClick={() => setSel({ pid: project.id, ids: [] })}>{t("Clear")}</button>
              </div>
            ) : (
              <span className="head-actions">
                <button type="button" className="btn small" onClick={() => setPreview(true)} disabled={!entries.length}>{t("Copy all")}</button>
                <button type="button" className="btn small primary" onClick={() => setPreview(true)} disabled={!entries.length}>{t("Export")}</button>
              </span>
            )}
          </div>

          {engineError && <div className="notice error">{t(engineError)}</div>}

          {project.sources.length === 0 ? (
            <div className="empty">
              <p>{t("No sources yet. Paste a link, DOI, ISBN, PubMed or arXiv ID above, or search by title.")}</p>
              <p>{t("Everything stays in this browser. Nothing expires, and there's no account or paywall.")}</p>
            </div>
          ) : (
            <ol key={`${project.id}:${project.styleId}`} className={`entries swap${rendered?.format.hangingIndent ? " hanging" : ""}${numeric ? " numeric" : ""}`}>
              {entries.map((e) => {
                const src = sourceById.get(e.id);
                if (!src) return null;
                const warnings = typeof src.csl._preformatted === "string" ? [] : itemWarnings(src.csl);
                return (
                  <Entry
                    key={e.id}
                    id={e.id}
                    html={e.html}
                    engine={engine}
                    warnings={warnings}
                    fresh={fresh === e.id}
                    open={intext === e.id}
                    onToggleIntext={() => setIntext(intext === e.id ? null : e.id)}
                    onEdit={() => setEditing({ item: src.csl, isNew: false })}
                    onDelete={() => remove([e.id])}
                    selected={selected.has(e.id)}
                    onSelect={(on, shift) => toggleSelect(e.id, on, shift)}
                    onMove={numeric && typeof src.csl._preformatted !== "string" ? (d) => lib.moveItem(e.id, d) : undefined}
                    canUp={(position.get(e.id) ?? 0) > 0}
                    canDown={(position.get(e.id) ?? 0) < project.sources.length - 1}
                    onCopy={async () => {
                      const ok = await copyRich(e.html, e.text);
                      showToast(ok ? t("Citation copied.") : t("Couldn't copy."));
                    }}
                    onCopyIntext={async (html, text) => {
                      const ok = await copyRich(html, text);
                      showToast(ok ? t("In-text citation copied.") : t("Couldn't copy."));
                    }}
                  />
                );
              })}
            </ol>
          )}

          {omitted.length > 0 && (
            <>
              <p className="omitted-note">
                {omitted.length === 1
                  ? t("This source isn't listed in the bibliography in this style. The style cites it only in notes or the text:")
                  : t("These sources aren't listed in the bibliography in this style. The style cites them only in notes or the text:")}
              </p>
              <ol className="entries">
                {omitted.map((src) => {
                  let html = "";
                  try {
                    html = engine?.citation([{ id: src.id }], engine.info.class === "note" ? "note" : "parenthetical").html ?? "";
                  } catch {}
                  return (
                    <Entry
                      key={src.id}
                      id={src.id}
                      html={html || src.csl.title || t("Untitled")}
                      engine={engine}
                      warnings={[]}
                      fresh={fresh === src.id}
                      open={intext === src.id}
                      onToggleIntext={() => setIntext(intext === src.id ? null : src.id)}
                      onEdit={() => setEditing({ item: src.csl, isNew: false })}
                      onDelete={() => remove([src.id])}
                      selected={selected.has(src.id)}
                      onSelect={(on, shift) => toggleSelect(src.id, on, shift)}
                      onCopy={async () => {
                        const ok = await copyRich(html, html.replace(/<[^>]+>/g, ""));
                        showToast(ok ? t("Citation copied.") : t("Couldn't copy."));
                      }}
                      onCopyIntext={async (h, text) => {
                        const ok = await copyRich(h, text);
                        showToast(ok ? t("Citation copied.") : t("Couldn't copy."));
                      }}
                    />
                  );
                })}
              </ol>
            </>
          )}
        </section>
      </main>

      <footer>
        <span>{account.username ? t("Free, no ads. Synced to your account.") : t("Free, no ads, no account needed. Saved in this browser.")}</span>
        <a href="https://arnay.garhyan.com">Made by Arnay Garhyan</a>
        <span className="footer-end">
          <LangSwitch />
          <ThemeToggle />
        </span>
      </footer>

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div>
            <strong>{t("Drop to cite")}</strong>
            <span>{t("PDFs are read on your device for their DOI or title. BibTeX, RIS and CSL-JSON files are imported.")}</span>
          </div>
        </div>
      )}

      {editing && (
        <Editor
          key={editing.item.id}
          item={editing.item}
          isNew={editing.isNew}
          initialKey={editing.initialKey}
          styleId={project.styleId}
          locale={project.locale}
          onCancel={() => setEditing(null)}
          onDelete={editing.isNew ? undefined : () => { remove([editing.item.id]); setEditing(null); }}
          onSave={(it) => {
            if (editing.isNew) {
              const [id] = lib.addItems([it], "manual");
              highlight(id);
            } else {
              lib.updateItem(it);
              highlight(it.id);
            }
            setEditing(null);
          }}
        />
      )}

      {picker && (
        <StylePicker
          styleId={project.styleId}
          locale={project.locale}
          onPick={(id) => {
            lib.setStyle(id);
            setPicker(false);
          }}
          onLocale={(l) => lib.setLocale(l)}
          onClose={() => setPicker(false)}
        />
      )}

      {preview && rendered && (
        <ExportPreview
          bib={exportBib!}
          paper={paper}
          onPaper={setPaper}
          scope={selected.size ? t("{n} selected", { n: selected.size }) : undefined}
          onCopy={copyAll} onExport={exportAs} onClose={() => setPreview(false)} />
      )}

      {accountOpen && (
        <AccountDialog
          account={account}
          onClose={() => setAccountOpen(false)}
          onClearLocal={() => lib.clearLocal()}
          onDone={(msg) => {
            setAccountOpen(false);
            showToast(msg);
          }}
        />
      )}

      {emojiOpen && project && (
        <EmojiDialog
          name={pname(project.name)}
          current={project.emoji ?? ""}
          onClose={() => setEmojiOpen(false)}
          onSave={(e) => {
            lib.setEmoji(e);
            setEmojiOpen(false);
          }}
        />
      )}

      {folderEdit && project && (
        <FolderDialog
          title={folderEdit.kind === "project" ? t("Folder for “{name}”", { name: project.name }) : t("Rename folder “{path}”", { path: folderEdit.path })}
          initial={folderEdit.kind === "project" ? project.folder ?? "" : folderEdit.path}
          folders={allFolders(lib.projects)}
          clearLabel={folderEdit.kind === "project" ? t("No folder") : t("Remove folder")}
          onClose={() => setFolderEdit(null)}
          onSave={(f) => {
            if (folderEdit.kind === "project") {
              lib.setFolder(f);
              showToast(f ? t("Moved to {folder}.", { folder: f }) : t("Taken out of its folder."));
            } else {
              lib.renameFolder(folderEdit.path, f);
              showToast(f ? t("Folder renamed to {folder}.", { folder: f }) : t("Folder removed. Its projects are kept."));
            }
            setFolderEdit(null);
          }}
        />
      )}

      {importing && <ImportDialog onImport={doImport} onClose={() => setImporting(false)} />}

      {scanning && <ScanDialog onIsbn={onScanned} onClose={closeScan} />}

      {incoming && (
        <div className="overlay">
          <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="incoming-title">
            <div className="dialog-head">
              <h2 id="incoming-title">{t("Add “{name}”?", { name: incoming.name })}</h2>
            </div>
            <div className="dialog-body">
              <p>
                {incoming.items.length === 1
                  ? t("This link holds a bibliography with 1 source. It will be added as a new project in this browser.")
                  : t("This link holds a bibliography with {n} sources. It will be added as a new project in this browser.", { n: incoming.items.length })}
              </p>
            </div>
            <div className="dialog-foot">
              <span className="spacer" />
              <button type="button" className="btn" onClick={() => setIncoming(null)}>{t("No thanks")}</button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  const now = Date.now();
                  restoreBackup([
                    {
                      name: incoming.name,
                      styleId: incoming.styleId,
                      locale: incoming.locale,
                      sources: incoming.items.map((csl) => ({ id: csl.id, csl, addedAt: now, updatedAt: now, origin: "import" as const })),
                    },
                  ]);
                  setIncoming(null);
                  showToast(t("Project added."));
                }}
              >
                {t("Add project")}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              {t("Undo")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
