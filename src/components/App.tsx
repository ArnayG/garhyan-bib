"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AccountDialog from "./AccountDialog";
import CiteTabs, { MODES, type CiteMode } from "./CiteTabs";
import Editor from "./Editor";
import Entry from "./Entry";
import ExportPreview from "./ExportPreview";
import ImportDialog from "./ImportDialog";
import StylePicker from "./StylePicker";
import ThemeToggle from "./ThemeToggle";
import { copyRich, copyText } from "@/lib/clipboard";
import { PREFORMATTED_KEY, TYPES, typeDefFor } from "@/lib/fields";
import { uid, useLibrary } from "@/lib/store";
import { itemWarnings } from "@/lib/text/clean";
import { findDuplicate } from "@/lib/text/dedupe";
import { detectIdentifier } from "@/lib/text/identifiers";
import { formatName } from "@/lib/text/names";
import { backupJson, linkToProject, parseBackup, projectToLink, type Transferred } from "@/lib/transfer";
import type { CslItem, IdentifierKind, LookupResponse, Source } from "@/lib/types";
import { useAccount } from "@/lib/useAccount";
import { useEngine } from "@/lib/useEngine";

const KIND_LABEL: Record<IdentifierKind, string> = {
  doi: "DOI", isbn: "ISBN", pmid: "PubMed ID", pmcid: "PubMed Central ID", arxiv: "arXiv ID",
  url: "Link", issn: "ISSN", search: "Search",
};

type Toast = { msg: string; undo?: () => void } | null;
type Results = { query: string; items: CslItem[]; providers: string[] } | null;

/** True on phone-width screens (for shorter placeholder text). */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 560px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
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
  const lib = useLibrary();
  const account = useAccount(lib);
  const [accountOpen, setAccountOpen] = useState(false);
  const [preview, setPreview] = useState(false);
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
  const [picker, setPicker] = useState(false);
  const [importing, setImporting] = useState(false);
  const [menu, setMenu] = useState<"project" | "export" | null>(null);
  const [intext, setIntext] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [incoming, setIncoming] = useState<Transferred | null>(null);
  const [renaming, setRenaming] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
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
      cancelled: "Google sign-in was cancelled.",
      expired: "That sign-in link expired. Try again.",
      state: "Sign-in didn't finish in this browser. Try again.",
      busy: "Too many sign-in attempts. Wait a few minutes.",
      unavailable: "Google sign-in isn't available right now.",
    };
    const t = setTimeout(() => {
      showToast(err ? why[err] ?? "Google sign-in failed. Try again." : "Signed in with Google. Your projects are synced.");
      q.delete("auth_error");
      q.delete("signed_in");
      const rest = q.toString();
      history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
    }, 0);
    return () => clearTimeout(t);
  }, [showToast]);

  // A project shared through a transfer link.
  useEffect(() => {
    if (!location.hash.includes("p=")) return;
    linkToProject(location.hash).then((p) => {
      if (p) setIncoming(p);
      history.replaceState(null, "", location.pathname + location.search);
    });
  }, []);

  // "/" focuses the add bar, like most search boxes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === "Escape") setMenu(null);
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
        showToast("That source is already in this bibliography.");
        highlight(dup);
        return null;
      }
      const [id] = lib.addItems([item], origin);
      highlight(id);
      return id;
    },
    [items, lib, showToast, highlight],
  );

  async function runBatch(lines: string[]) {
    let added = 0;
    const failed: string[] = [];
    const queue = lines.slice();
    const found: CslItem[] = [];
    let done = 0;
    setProgress(`Looking up 0 of ${lines.length}…`);
    const worker = async () => {
      while (queue.length) {
        const line = queue.shift()!;
        const res = await lookup(line);
        done++;
        setProgress(`Looking up ${done} of ${lines.length}…`);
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
    const t = TYPES.find((x) => x.key === key);
    // Carry a typed title (not a link or ID) into the form.
    const title = q && !q.includes("\n") && detectIdentifier(q).kind === "search" ? q : undefined;
    const item: CslItem = key === PREFORMATTED_KEY ? { id: uid(), type: "document", _preformatted: q } : { id: uid(), type: t?.type ?? "webpage", ...(title ? { title } : {}) };
    setResults(null);
    setEditing({ item, isNew: true, initialKey: key });
  }

  async function submit() {
    const q = query.trim();
    if (!q || busy) return;
    setNotice(null);
    setResults(null);
    const lines = q.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (mode === "preformatted") {
      const ids = lib.addItems(lines.map((line) => ({ id: uid(), type: "document", _preformatted: line }) as CslItem), "manual");
      setQuery("");
      if (ids.length) highlight(ids[ids.length - 1]);
      setNotice({ text: `Added ${ids.length} pre-formatted citation${ids.length === 1 ? "" : "s"}. They're kept exactly as typed.` });
      return;
    }
    setBusy(true);
    try {
      if (lines.length > 1) {
        const { added, failed } = await runBatch(lines);
        setQuery("");
        setNotice(
          failed.length
            ? { text: `Added ${added}. Couldn't find ${failed.length}: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}`, error: true }
            : { text: `Added ${added} source${added === 1 ? "" : "s"}.` },
        );
        return;
      }
      const res = await lookup(q);
      if (res.error && !res.items?.length) {
        setNotice({ text: res.error, error: true });
        return;
      }
      if (res.kind === "search") {
        if (!res.items.length) setNotice({ text: "Nothing found. Try the exact title, or a link, DOI or ISBN." });
        else {
          // On the Book or Journal tab, show that kind of source first.
          const prefer = modeInfo.prefer;
          const items = prefer ? [...res.items].sort((a, b) => Number(!prefer.includes(String(a.type))) - Number(!prefer.includes(String(b.type)))) : res.items;
          setResults({ query: q, items, providers: res.providers ?? [] });
        }
        return;
      }
      if (!res.items.length) {
        setNotice({ text: res.warnings?.[0] ?? "Couldn't find that. You can enter it by hand.", error: true });
        return;
      }
      const id = addOne(res.items[0], res.kind);
      if (id) {
        setQuery("");
        if (res.warnings?.length) setNotice({ text: res.warnings.join(" ") });
      }
    } finally {
      setBusy(false);
    }
  }

  async function doImport(text: string): Promise<string | null> {
    const backup = parseBackup(text);
    if (backup) {
      restoreBackup(backup);
      showToast(`Restored ${backup.length} project${backup.length === 1 ? "" : "s"}.`);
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
      if (b.failed.length) res.errors.push(`Couldn't find ${b.failed.length} of the links or IDs.`);
    }
    if (!added && !res.errors.length) return "Nothing to import was found in that text.";
    if (!added) return res.errors.slice(0, 3).join(" ");
    setImporting(false);
    showToast(`Imported ${added} source${added === 1 ? "" : "s"}${res.errors.length ? ` (${res.errors.length} skipped)` : ""}.`);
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
  const numeric = !!rendered?.format.secondFieldAlign;
  const styleLabel = engine?.info.title ?? project?.styleId ?? "";

  async function copyAll(): Promise<boolean> {
    if (!rendered || !entries.length) return false;
    const { bibliographyClipboardHtml, bibliographyPlainText } = await import("@/lib/formats/export");
    const ok = await copyRich(bibliographyClipboardHtml(rendered, { includeTitle: true }), bibliographyPlainText(rendered));
    showToast(ok ? "Copied. Paste it into your document." : "Couldn't copy. Try a download instead.");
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
          if (rendered) await download(await f.exportDocx(rendered), `${name}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
          break;
        case "rtf":
          if (rendered) await download(f.exportRtf(rendered), `${name}.rtf`, "application/rtf");
          break;
        case "html":
          if (rendered) await download(f.exportHtml(rendered), `${name}.html`, "text/html");
          break;
        case "txt":
          if (rendered) await download(f.bibliographyPlainText(rendered), `${name}.txt`, "text/plain");
          break;
        case "bibtex":
          await download(f.exportBibtex(items), `${name}.bib`, "application/x-bibtex");
          break;
        case "biblatex":
          await download(f.exportBiblatex(items), `${name}.bib`, "application/x-bibtex");
          break;
        case "ris":
          await download(f.exportRis(items), `${name}.ris`, "application/x-research-info-systems");
          break;
        case "csl":
          await download(f.exportCslJson(items), `${name}.json`, "application/json");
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
      showToast("Export failed. Try another format.");
    }
  }

  function remove(ids: string[]) {
    if (!project) return;
    const removed = project.sources.filter((s) => ids.includes(s.id));
    lib.removeItems(ids);
    if (intext && ids.includes(intext)) setIntext(null);
    showToast(ids.length === 1 ? "Source deleted." : `${ids.length} sources deleted.`, () => lib.restoreItems(removed));
  }

  if (!lib.ready || !project) {
    return <div className="app" />;
  }

  const detected = query.trim() && !query.includes("\n") ? detectIdentifier(query) : null;
  const lineCount = query.split(/\n+/).filter((s) => s.trim()).length;
  const sourceById = new Map(project.sources.map((s) => [s.id, s]));
  const shownIds = new Set(entries.map((e) => e.id));
  const omitted = rendered ? project.sources.filter((s) => !shownIds.has(s.id)) : [];

  return (
    <div className="app">
      <header className="top">
        <Link className="brand" href="/">Bib</Link>
        <span className="spacer" />
        {account.configured && (
          <button type="button" className="link-btn" onClick={() => setAccountOpen(true)}>
            {account.username ? account.username : "Sign in"}
          </button>
        )}
        <div className="menu-wrap">
          <button type="button" className="picker" aria-haspopup="menu" aria-expanded={menu === "project"} onClick={() => setMenu(menu === "project" ? null : "project")}>
            <span className="value">{project.name}</span>
            <span className="caret">▼</span>
          </button>
          {menu === "project" && (
            <div className="menu" role="menu">
              <div className="menu-label">Projects</div>
              {lib.projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitem"
                  className={p.id === project.id ? "current" : ""}
                  onClick={() => {
                    lib.selectProject(p.id);
                    setMenu(null);
                    setResults(null);
                    setIntext(null);
                  }}
                >
                  {p.name} <span style={{ color: "var(--faint)" }}>· {p.sources.length}</span>
                </button>
              ))}
              <hr />
              <button type="button" role="menuitem" onClick={() => { lib.createProject(`Bibliography ${lib.projects.length + 1}`); setMenu(null); setResults(null); }}>New project</button>
              <button type="button" role="menuitem" onClick={() => { setRenaming(true); setMenu(null); }}>Rename</button>
              <button type="button" role="menuitem" onClick={() => { lib.duplicateProject(); setMenu(null); }}>Duplicate</button>
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  setMenu(null);
                  const link = await projectToLink(project);
                  const ok = await copyText(link);
                  showToast(ok ? "Link copied. Open it on another device to add this project there." : "Couldn't copy the link.");
                }}
              >
                Copy link to move or share
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenu(null); download(backupJson(lib.projects), "bib-backup.json", "application/json"); }}>
                Back up all projects
              </button>
              <hr />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  const p = project;
                  lib.deleteProject(p.id);
                  showToast(`Deleted “${p.name}”.`, () => restoreBackup([p]));
                }}
              >
                Delete project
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
              defaultValue={project.name}
              aria-label="Project name"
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
            <h1 onDoubleClick={() => setRenaming(true)} title="Double-click to rename">{project.name}</h1>
            <button type="button" className="rename-hint" onClick={() => setRenaming(true)}>
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
              <span className="hint-mouse">double-click to rename</span>
              <span className="hint-touch">rename</span>
            </button>
          </div>
        )}

        <div className="controls">
          <button type="button" className="picker" onClick={() => setPicker(true)} aria-label={`Citation style: ${styleLabel}. Change style`}>
            <span className="label">Style</span>
            <span className="value">{loading && !engine ? "Loading…" : styleLabel}</span>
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
            <label htmlFor="q" className="sr-only">Add a source</label>
            <textarea
              id="q"
              ref={inputRef}
              rows={1}
              value={query}
              placeholder={narrow ? modeInfo.short : modeInfo.placeholder}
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
            <button type="submit" className="btn primary" disabled={busy || !query.trim()}>
              {busy ? <span className="spin" aria-label="Looking up" /> : "Cite"}
            </button>
          </form>
          <div className="add-meta">
            {progress ? (
              <span>{progress}</span>
            ) : mode === "preformatted" ? (
              <span>{lineCount > 1 ? `${lineCount} citations, kept exactly as typed` : "Kept exactly as typed. Italics can be added in Edit"}</span>
            ) : lineCount > 1 ? (
              <span className="detected">{lineCount} lines: each will be looked up</span>
            ) : detected ? (
              <span className="detected">{KIND_LABEL[detected.kind]}{detected.kind !== "search" ? " detected" : ""}</span>
            ) : (
              <span className="kbd-hint">Shift+Enter for several at once</span>
            )}
            <span className="spacer" />
            <button type="button" className="link-btn" onClick={() => openType(modeInfo.manualKey)}>
              Enter manually
            </button>
            <button type="button" className="link-btn" onClick={() => setImporting(true)}>Import</button>
          </div>

          {notice && <div className={`notice${notice.error ? " error" : ""}`} role="status">{notice.text}</div>}

          {results && (
            <div className="results">
              <div className="results-head">
                <span>Choose a source</span>
                <button type="button" className="link-btn" onClick={() => setResults(null)}>Close</button>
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
                  <div className="r-title">{it.title ?? "Untitled"}</div>
                  <div className="r-meta">
                    <span className="r-kind">{typeDefFor(it).label}</span>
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
                <div className="r-meta">Not here? Enter it manually.</div>
              </button>
            </div>
          )}
        </div>

        <section aria-labelledby="bib-title">
          <div className="bib-head">
            <h2 id="bib-title">
              {rendered?.title ?? "Bibliography"}
              <span className="count">{project.sources.length}</span>
            </h2>
            <button type="button" className="btn small" onClick={() => setPreview(true)} disabled={!entries.length}>Copy all</button>
            <button type="button" className="btn small primary" onClick={() => setPreview(true)} disabled={!entries.length}>Export</button>
          </div>

          {engineError && <div className="notice error">{engineError}</div>}

          {project.sources.length === 0 ? (
            <div className="empty">
              <p>No sources yet. Paste a link, DOI, ISBN, PubMed or arXiv ID above, or search by title.</p>
              <p>Everything stays in this browser. Nothing expires, and there&apos;s no account or paywall.</p>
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
                    onCopy={async () => {
                      const ok = await copyRich(e.html, e.text);
                      showToast(ok ? "Citation copied." : "Couldn't copy.");
                    }}
                    onCopyIntext={async (html, text) => {
                      const ok = await copyRich(html, text);
                      showToast(ok ? "In-text citation copied." : "Couldn't copy.");
                    }}
                  />
                );
              })}
            </ol>
          )}

          {omitted.length > 0 && (
            <>
              <p className="omitted-note">
                {omitted.length === 1 ? "This source isn't" : "These sources aren't"} listed in the bibliography in this style. The style cites
                {omitted.length === 1 ? " it" : " them"} only in notes or the text:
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
                      html={html || src.csl.title || "Untitled"}
                      engine={engine}
                      warnings={[]}
                      fresh={fresh === src.id}
                      open={intext === src.id}
                      onToggleIntext={() => setIntext(intext === src.id ? null : src.id)}
                      onEdit={() => setEditing({ item: src.csl, isNew: false })}
                      onDelete={() => remove([src.id])}
                      onCopy={async () => {
                        const ok = await copyRich(html, html.replace(/<[^>]+>/g, ""));
                        showToast(ok ? "Citation copied." : "Couldn't copy.");
                      }}
                      onCopyIntext={async (h, t) => {
                        const ok = await copyRich(h, t);
                        showToast(ok ? "Citation copied." : "Couldn't copy.");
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
        <span>{account.username ? "Free, no ads. Synced to your account." : "Free, no ads, no account needed. Saved in this browser."}</span>
        <a href="https://arnay.garhyan.com">Made by Arnay Garhyan</a>
        <ThemeToggle />
      </footer>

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
        <ExportPreview bib={rendered} onCopy={copyAll} onExport={exportAs} onClose={() => setPreview(false)} />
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

      {importing && <ImportDialog onImport={doImport} onClose={() => setImporting(false)} />}

      {incoming && (
        <div className="overlay">
          <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="incoming-title">
            <div className="dialog-head">
              <h2 id="incoming-title">Add “{incoming.name}”?</h2>
            </div>
            <div className="dialog-body">
              <p>
                This link holds a bibliography with {incoming.items.length} source{incoming.items.length === 1 ? "" : "s"}. It will be added as a new project in this browser.
              </p>
            </div>
            <div className="dialog-foot">
              <span className="spacer" />
              <button type="button" className="btn" onClick={() => setIncoming(null)}>No thanks</button>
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
                  showToast("Project added.");
                }}
              >
                Add project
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
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
