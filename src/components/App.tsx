"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AccountDialog from "./AccountDialog";
import CiteTabs, { MODES, type CiteMode } from "./CiteTabs";
import Editor from "./Editor";
import ExportPreview, { withPaper } from "./ExportPreview";
import EmojiDialog from "./EmojiDialog";
import FolderDialog from "./FolderDialog";
import ImportDialog from "./ImportDialog";
import ScanDialog, { canScan } from "./ScanDialog";
import StylePicker from "./StylePicker";
import LangSwitch from "./LangSwitch";
import ThemeToggle from "./ThemeToggle";
import EntryRow from "./app/EntryRow";
import FolderItems from "./app/FolderItems";
import IncomingDialog from "./app/IncomingDialog";
import { useFileDrop, useMediaQuery, useOpenFolders, usePaper, useSignInResult, useStableHandlers, useToast } from "./app/hooks";
import { KIND_LABEL, authorsLine, download, lookup, newItems, safeName, year } from "./app/util";
import { copyRich, copyText } from "@/lib/clipboard";
import { PREFORMATTED_KEY, TYPES, typeDefFor } from "@/lib/fields";
import { uid, useLibrary } from "@/lib/store";
import { itemWarnings, type FieldWarning } from "@/lib/text/clean";
import { findDuplicate } from "@/lib/text/dedupe";
import { detectIdentifier } from "@/lib/text/identifiers";
import { allFolders, folderTree } from "@/lib/folders";
import { backupJson, linkToProject, parseBackup, projectToLink, type Transferred } from "@/lib/transfer";
import type { CslItem, Source } from "@/lib/types";
import type { RenderedEntry } from "@/lib/useEngine";
import { translate, useLang } from "@/lib/i18n";
import { useAccount } from "@/lib/useAccount";
import { useEngine } from "@/lib/useEngine";

type Results = { query: string; items: CslItem[]; providers: string[] } | null;

const NO_SOURCES: Source[] = [];
const NO_ENTRIES: RenderedEntry[] = [];
const NO_WARNINGS: FieldWarning[] = [];

/** Field warnings per CSL object. Items are replaced, never mutated, so this stays correct and keeps row props stable. */
const warningCache = new WeakMap<CslItem, FieldWarning[]>();
function warningsFor(csl: CslItem): FieldWarning[] {
  if (typeof csl._preformatted === "string") return NO_WARNINGS;
  let w = warningCache.get(csl);
  if (!w) warningCache.set(csl, (w = itemWarnings(csl)));
  return w;
}

const isTextField = (el: HTMLElement) => /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;

/** Starts loading the citation engine as soon as someone is about to add a source. */
function warmEngine() {
  void import("@/lib/cite/engine");
}

export default function App() {
  const lang = useLang();
  // Same as useT(), but stable per language so it can sit in hook dependency lists.
  const t = useCallback((en: string, vars?: Record<string, string | number>) => translate(lang, en, vars), [lang]);
  const lib = useLibrary();
  /** The starter project's built-in name shows in the chosen language; names people type are left alone. */
  const pname = useCallback((name: string) => (name === "My bibliography" ? t("My bibliography") : name), [t]);
  const account = useAccount(lib);
  const { toast, showToast, hideToast } = useToast();
  const [paper, setPaper] = usePaper();
  const [openFolders, toggleFolder] = useOpenFolders();
  const project = lib.project;
  const sources = project?.sources ?? NO_SOURCES;
  const items = useMemo(() => sources.map((s) => s.csl), [sources]);
  const { engine, bib, error: engineError, loading } = useEngine(project?.styleId, project?.locale, items);

  const [accountOpen, setAccountOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [sel, setSel] = useState<{ pid: string; ids: string[]; last?: string }>({ pid: "", ids: [] });
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [results, setResults] = useState<Results>(null);
  const [editing, setEditing] = useState<{ item: CslItem; isNew: boolean; initialKey?: string } | null>(null);
  const [mode, setMode] = useState<CiteMode>("auto");
  const modeInfo = MODES.find((m) => m.mode === mode) ?? MODES[0];
  // Phones get shorter placeholder text; the smallest get the shortest so it fits on one line.
  const narrow = useMediaQuery("(max-width: 560px)");
  const tiny = useMediaQuery("(max-width: 380px)");
  const [picker, setPicker] = useState(false);
  const [importing, setImporting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [menu, setMenu] = useState<"project" | "export" | "move" | null>(null);
  const [intext, setIntext] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<Transferred | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  /** Folder dialog: put the current project in a folder, or rename a folder. */
  const [folderEdit, setFolderEdit] = useState<{ kind: "project" } | { kind: "folder"; path: string } | null>(null);
  const [can, setCan] = useState({ paste: false, scan: false });
  useEffect(() => {
    // Feature checks after mount. Scanning is only offered on phones and tablets:
    // holding a book up to a laptop webcam is awkward.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCan({ paste: !!navigator.clipboard?.readText, scan: canScan() && matchMedia("(pointer: coarse)").matches });
  }, []);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Heading per manual: APA's is bold; it's centered in every style.
  const styleId = project?.styleId;
  const rendered = useMemo(
    () => (bib && styleId !== undefined ? { ...bib, titleStyle: { bold: /^apa/.test(styleId), align: "center" as const } } : bib),
    [bib, styleId],
  );
  const entries = rendered?.entries ?? NO_ENTRIES;
  const numeric = !!rendered?.format.secondFieldAlign;

  /** Lookups over the project's sources, rebuilt only when the sources or the rendered list change. */
  const view = useMemo(() => {
    const index = new Map(sources.map((s, i) => [s.id, i]));
    const listed = new Set(entries.map((e) => e.id));
    // Sources the style leaves out of the bibliography (it cites them only in notes or the text).
    const unlisted = sources.filter((s) => !listed.has(s.id));
    // Display order, used for select-all and shift-click ranges.
    const orderIds = [...entries.map((e) => e.id), ...unlisted.map((s) => s.id)];
    return { index, unlisted, orderIds };
  }, [sources, entries]);
  const omitted = rendered ? view.unlisted : NO_SOURCES;
  // Omitted sources show their in-text citation instead ("" if it can't be made).
  const omittedHtml = useMemo(
    () =>
      omitted.map((src) => {
        try {
          return engine?.citation([{ id: src.id }], engine.info.class === "note" ? "note" : "parenthetical").html ?? "";
        } catch {
          return "";
        }
      }),
    [engine, omitted],
  );

  const projectId = project?.id;
  const selected = useMemo(
    () => new Set(projectId && sel.pid === projectId ? sel.ids.filter((id) => view.index.has(id)) : []),
    [projectId, sel, view],
  );
  const allSelected = useMemo(() => view.orderIds.length > 0 && view.orderIds.every((id) => selected.has(id)), [view, selected]);
  // Copy and export act on the selection when there is one.
  const scoped = useMemo(
    () => (rendered && selected.size ? { ...rendered, entries: rendered.entries.filter((e) => selected.has(e.id)) } : rendered),
    [rendered, selected],
  );
  const exportBib = useMemo(() => (scoped ? withPaper(scoped, paper) : scoped), [scoped, paper]);
  const exportItems = useMemo(() => (selected.size ? items.filter((it) => selected.has(it.id)) : items), [items, selected]);
  const styleLabel = engine?.info.title ?? project?.styleId ?? "";

  const highlight = useCallback((id: string) => {
    setFresh(id);
    setTimeout(() => document.getElementById(`e-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    setTimeout(() => setFresh((f) => (f === id ? null : f)), 2400);
  }, []);

  async function copyWithToast(html: string, text: string, okMsg: string) {
    const ok = await copyRich(html, text);
    showToast(ok ? okMsg : t("Couldn't copy."));
  }

  function addOne(item: CslItem, origin: Source["origin"]) {
    const dup = findDuplicate(item, items);
    if (dup) {
      showToast(t("That source is already in this bibliography."));
      highlight(dup);
      return null;
    }
    const [id] = lib.addItems([item], origin);
    highlight(id);
    return id;
  }

  /** Looks up several lines, four at a time, and adds what was found (skipping duplicates). */
  async function runBatch(lines: string[]) {
    const queue = lines.slice();
    const found: CslItem[] = [];
    const failed: string[] = [];
    let done = 0;
    const report = () => setProgress(t("Looking up {done} of {total}…", { done, total: lines.length }));
    report();
    const worker = async () => {
      while (queue.length) {
        const line = queue.shift()!;
        const res = await lookup(line);
        done++;
        report();
        if (res.items?.length) found.push(res.items[0]);
        else failed.push(line);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const added = newItems(found, items);
    if (added.length) lib.addItems(added, "import");
    setProgress(null);
    return { added: added.length, failed };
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

  /** One in-text citation (or footnote) covering every selected source, e.g. (Doe, 2020; Roe, 2021). */
  async function copyCombined() {
    if (!engine) return;
    const ids = sources.filter((x) => selected.has(x.id)).map((x) => ({ id: x.id }));
    try {
      const c = engine.citation(ids, engine.info.class === "note" ? "note" : "parenthetical");
      await copyWithToast(c.html, c.text, t("Copied {text}", { text: c.text }));
    } catch {
      showToast(t("Couldn't make that citation."));
    }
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
        // A descriptive file name (three words or more) is the fallback title.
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
      const search = one.q ?? one.title;
      if (search) {
        setQuery(search);
        await submit(search);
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

  /** Imports a backup file or reference text. Returns an error message, or null when something was added. */
  async function doImport(text: string): Promise<string | null> {
    const backup = parseBackup(text);
    if (backup) {
      lib.importProjects(backup);
      showToast(backup.length === 1 ? t("Restored 1 project.") : t("Restored {n} projects.", { n: backup.length }));
      setImporting(false);
      return null;
    }
    const { importText } = await import("@/lib/formats/import");
    const res = await importText(text);
    const parsed = newItems(res.items, items);
    if (parsed.length) lib.addItems(parsed, "import");
    let added = parsed.length;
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
          if (exportBib) download(await f.exportDocx(exportBib), `${name}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
          break;
        case "rtf":
          if (exportBib) download(f.exportRtf(exportBib), `${name}.rtf`, "application/rtf");
          break;
        case "html":
          if (exportBib) download(f.exportHtml(exportBib), `${name}.html`, "text/html");
          break;
        case "txt":
          if (exportBib) download(f.bibliographyPlainText(exportBib), `${name}.txt`, "text/plain");
          break;
        case "bibtex":
          download(f.exportBibtex(exportItems), `${name}.bib`, "application/x-bibtex");
          break;
        case "biblatex":
          download(f.exportBiblatex(exportItems), `${name}.bib`, "application/x-bibtex");
          break;
        case "ris":
          download(f.exportRis(exportItems), `${name}.ris`, "application/x-research-info-systems");
          break;
        case "csl":
          download(f.exportCslJson(exportItems), `${name}.json`, "application/json");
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
    const removed = sources.filter((s) => ids.includes(s.id));
    lib.removeItems(ids);
    if (intext && ids.includes(intext)) setIntext(null);
    showToast(ids.length === 1 ? t("Source deleted.") : t("{n} sources deleted.", { n: ids.length }), () => lib.restoreItems(removed));
  }

  function clearSelection() {
    if (project) setSel({ pid: project.id, ids: [] });
  }

  function toggleSelect(id: string, on: boolean, shift: boolean) {
    if (!project) return;
    const cur = new Set(selected);
    const { orderIds } = view;
    if (shift && sel.last && sel.pid === project.id) {
      // Shift-click selects the whole range, like a file list.
      const a = orderIds.indexOf(sel.last);
      const b = orderIds.indexOf(id);
      if (a >= 0 && b >= 0) {
        for (const x of orderIds.slice(Math.min(a, b), Math.max(a, b) + 1)) {
          if (on) cur.add(x);
          else cur.delete(x);
        }
      }
    } else if (on) cur.add(id);
    else cur.delete(id);
    setSel({ pid: project.id, ids: [...cur], last: id });
  }

  function moveSelected(targetId: string | null, name: string) {
    const ids = [...selected];
    lib.transferItems(ids, targetId ?? { newName: name });
    setMenu(null);
    clearSelection();
    showToast(ids.length === 1 ? t("Moved 1 source to {name}.", { name }) : t("Moved {n} sources to {name}.", { n: ids.length, name }));
  }

  // Identity-stable handlers for window listeners, the scanner and the memoized entry rows.
  const actions = useStableHandlers({
    undo: () => { if (lib.canUndo) { lib.undo(); showToast(t("Undone.")); } },
    redo: () => { if (lib.canRedo) { lib.redo(); showToast(t("Redone.")); } },
    files: (f: File[]) => void handleFiles(f),
    scanned: (isbn: string) => {
      setScanning(false);
      setQuery(isbn);
      void submit(isbn);
    },
    toggleIntext: (id: string) => setIntext(intext === id ? null : id),
    edit: (id: string) => {
      const i = view.index.get(id);
      if (i !== undefined) setEditing({ item: sources[i].csl, isNew: false });
    },
    remove: (id: string) => remove([id]),
    select: toggleSelect,
    move: (id: string, delta: -1 | 1) => lib.moveItem(id, delta),
    copy: (html: string, text: string, isIntext: boolean) => void copyWithToast(html, text, isIntext ? t("In-text citation copied.") : t("Citation copied.")),
  });
  const closeScan = useCallback(() => setScanning(false), []);

  useSignInResult(showToast, t);
  const dragging = useFileDrop(actions.files);

  // A project shared through a transfer link.
  useEffect(() => {
    if (!location.hash.includes("p=")) return;
    linkToProject(location.hash).then((p) => {
      if (p) setIncoming(p);
      history.replaceState(null, "", location.pathname + location.search);
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = isTextField(e.target as HTMLElement);
      // "/" focuses the add bar, like most search boxes.
      if (e.key === "/" && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === "Escape") setMenu(null);
      // Ctrl/Cmd+Z undoes the last change to the library; text fields and dialogs keep their own.
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !typing && !document.querySelector(".overlay")) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) { e.preventDefault(); actions.undo(); }
        else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); actions.redo(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions]);

  // Clicking outside an open menu closes it.
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".menu-wrap")) setMenu(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  if (!lib.ready || !project) {
    return <div className="app" />;
  }

  const detected = query.trim() && !query.includes("\n") ? detectIdentifier(query) : null;
  const lineCount = query.split(/\n+/).filter((s) => s.trim()).length;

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
              <FolderItems
                node={folderTree(lib.projects)}
                depth={0}
                currentId={project.id}
                currentFolder={project.folder ?? ""}
                openFolders={openFolders}
                projectName={pname}
                onToggle={toggleFolder}
                onPick={(id) => {
                  lib.selectProject(id);
                  setMenu(null);
                  setResults(null);
                  setIntext(null);
                }}
                onRename={(path) => {
                  setFolderEdit({ kind: "folder", path });
                  setMenu(null);
                }}
              />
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
                  const ok = await copyText(await projectToLink(project));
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
                  showToast(t("Deleted “{name}”.", { name: p.name }), () => lib.importProjects([p]));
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
                // Grow with the text, up to 200px.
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
            {can.paste && !query && !busy && (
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
            {can.scan && mode !== "preformatted" && (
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
                    if (addOne(it, "search")) {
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
            {sources.length > 0 && (
              <input
                type="checkbox"
                className="pick"
                aria-label={allSelected ? t("Clear selection") : t("Select all sources")}
                title={allSelected ? t("Clear selection") : t("Select all")}
                checked={allSelected}
                ref={(el) => {
                  if (el) el.indeterminate = selected.size > 0 && !allSelected;
                }}
                onChange={() => setSel({ pid: project.id, ids: allSelected ? [] : view.orderIds })}
              />
            )}
            <h2 id="bib-title">
              {rendered?.title ?? t("Bibliography")}
              <span className="count">{sources.length}</span>
            </h2>
            {(lib.canUndo || lib.canRedo) && (
              <span className="history-btns">
                <button type="button" className="icon-btn" aria-label={t("Undo")} title={t("Undo (Ctrl+Z)")} disabled={!lib.canUndo} onClick={actions.undo}>
                  <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
                </button>
                <button type="button" className="icon-btn" aria-label={t("Redo")} title={t("Redo (Ctrl+Shift+Z)")} disabled={!lib.canRedo} onClick={actions.redo}>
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
                <button type="button" className="btn small" onClick={() => { remove([...selected]); clearSelection(); }}>{t("Delete")}</button>
                <button type="button" className="link-btn" onClick={clearSelection}>{t("Clear")}</button>
              </div>
            ) : (
              <span className="head-actions">
                <button type="button" className="btn small" onClick={() => setPreview(true)} disabled={!entries.length}>{t("Copy all")}</button>
                <button type="button" className="btn small primary" onClick={() => setPreview(true)} disabled={!entries.length}>{t("Export")}</button>
              </span>
            )}
          </div>

          {engineError && <div className="notice error">{t(engineError)}</div>}

          {sources.length === 0 ? (
            <div className="empty">
              <p>{t("No sources yet. Paste a link, DOI, ISBN, PubMed or arXiv ID above, or search by title.")}</p>
              <p>{t("Everything stays in this browser. Nothing expires, and there's no account or paywall.")}</p>
            </div>
          ) : (
            <ol key={`${project.id}:${project.styleId}`} className={`entries swap${rendered?.format.hangingIndent ? " hanging" : ""}${numeric ? " numeric" : ""}`}>
              {entries.map((e) => {
                const i = view.index.get(e.id);
                if (i === undefined) return null;
                const csl = sources[i].csl;
                return (
                  <EntryRow
                    key={e.id}
                    id={e.id}
                    html={e.html}
                    copyHtml={e.html}
                    copyText={e.text}
                    engine={engine}
                    warnings={warningsFor(csl)}
                    fresh={fresh === e.id}
                    open={intext === e.id}
                    selected={selected.has(e.id)}
                    movable={numeric && typeof csl._preformatted !== "string"}
                    canUp={i > 0}
                    canDown={i < sources.length - 1}
                    intextToast
                    actions={actions}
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
                {omitted.map((src, i) => {
                  const html = omittedHtml[i];
                  return (
                    <EntryRow
                      key={src.id}
                      id={src.id}
                      html={html || src.csl.title || t("Untitled")}
                      copyHtml={html}
                      copyText={html.replace(/<[^>]+>/g, "")}
                      engine={engine}
                      warnings={NO_WARNINGS}
                      fresh={fresh === src.id}
                      open={intext === src.id}
                      selected={selected.has(src.id)}
                      movable={false}
                      intextToast={false}
                      actions={actions}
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

      {preview && exportBib && (
        <ExportPreview
          bib={exportBib}
          paper={paper}
          onPaper={setPaper}
          scope={selected.size ? t("{n} selected", { n: selected.size }) : undefined}
          onCopy={copyAll}
          onExport={exportAs}
          onClose={() => setPreview(false)}
        />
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

      {emojiOpen && (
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

      {folderEdit && (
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

      {scanning && <ScanDialog onIsbn={actions.scanned} onClose={closeScan} />}

      {incoming && (
        <IncomingDialog
          incoming={incoming}
          onClose={() => setIncoming(null)}
          onAdd={() => {
            const now = Date.now();
            lib.importProjects([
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
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                hideToast();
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
