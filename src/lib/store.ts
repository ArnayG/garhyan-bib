"use client";
/**
 * Bibliographies live in this browser's localStorage (an optional account
 * syncs them, see useAccount). Every read and write is guarded so a blocked
 * or full storage never breaks the page.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { normalizeFolder, renameFolderPath } from "./folders";
import { mergeLibraries, type Library as SyncLibrary } from "./sync";
import type { CslItem, Project, Source } from "./types";

const KEY = "bib:v1";
const DEFAULT_STYLE = "apa";

type State = { projects: Project[]; currentId: string; deleted?: Record<string, number> };

export function uid(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

function newProject(name = "My bibliography", styleId = DEFAULT_STYLE): Project {
  const now = Date.now();
  return { id: uid(), name, styleId, locale: "", sources: [], createdAt: now, updatedAt: now };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (Array.isArray(s.projects) && s.projects.length) {
        if (!s.projects.some((p) => p.id === s.currentId)) s.currentId = s.projects[0].id;
        return s;
      }
    }
  } catch {}
  const p = newProject();
  return { projects: [p], currentId: p.id };
}

/**
 * Brings back an earlier state for undo or redo. Projects that change are
 * stamped as just edited, and tombstones are fixed up, so account sync keeps
 * the undone version instead of overwriting it.
 */
export function revive(target: State, cur: State, now = Date.now()): State {
  const curById = new Map(cur.projects.map((p) => [p.id, p]));
  const projects = target.projects.map((p) => (curById.get(p.id) === p ? p : { ...p, updatedAt: now }));
  const ids = new Set(projects.map((p) => p.id));
  const deleted: Record<string, number> = { ...(cur.deleted ?? {}), ...(target.deleted ?? {}) };
  for (const id of ids) delete deleted[id];
  for (const p of cur.projects) if (!ids.has(p.id)) deleted[p.id] = now;
  const currentId = ids.has(target.currentId) ? target.currentId : projects[0]?.id ?? target.currentId;
  return { projects, currentId, deleted };
}

const HISTORY = 50;
type History = { s: State | null; past: State[]; future: State[] };

function save(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

/** The project with one optional field set, or without it when the value is empty. */
function withField<K extends "emoji" | "folder">(p: Project, key: K, value: string | undefined): Project {
  const rest = { ...p };
  delete rest[key];
  return value ? { ...rest, [key]: value } : rest;
}

export function useLibrary() {
  const [h, setH] = useState<History>({ s: null, past: [], future: [] });
  const state = h.s;

  useEffect(() => {
    // Reading localStorage has to wait until after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setH({ s: load(), past: [], future: [] });
    // Keep tabs in sync. Another tab's change starts a fresh undo history here.
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setH({ s: load(), past: [], future: [] });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  /** Applies a change. Recorded changes can be undone. */
  const update = useCallback((fn: (s: State) => State, record = true) => {
    setH((h) => {
      if (!h.s) return h;
      const next = fn(h.s);
      if (next === h.s) return h;
      save(next);
      return record ? { s: next, past: [...h.past.slice(-(HISTORY - 1)), h.s], future: [] } : { ...h, s: next };
    });
  }, []);

  const undo = useCallback(() => {
    setH((h) => {
      if (!h.s || !h.past.length) return h;
      const s = revive(h.past[h.past.length - 1], h.s);
      save(s);
      return { s, past: h.past.slice(0, -1), future: [h.s, ...h.future] };
    });
  }, []);

  const redo = useCallback(() => {
    setH((h) => {
      if (!h.s || !h.future.length) return h;
      const s = revive(h.future[0], h.s);
      save(s);
      return { s, past: [...h.past, h.s], future: h.future.slice(1) };
    });
  }, []);

  const project = state?.projects.find((p) => p.id === state.currentId) ?? null;
  // Kept stable between renders so sync only reacts to real changes.
  const projects = state?.projects;
  const deleted = state?.deleted;
  const library = useMemo<SyncLibrary | null>(() => (projects ? { projects, deleted: deleted ?? {} } : null), [projects, deleted]);

  const updateProject = useCallback(
    (fn: (p: Project) => Project) =>
      update((s) => ({
        ...s,
        projects: s.projects.map((p) => (p.id === s.currentId ? { ...fn(p), updatedAt: Date.now() } : p)),
      })),
    [update],
  );

  /** Merges a library from the account into this browser's copy. */
  const applyLibrary = useCallback(
    (remote: SyncLibrary) =>
      update((s) => {
        const merged = mergeLibraries({ projects: s.projects, deleted: s.deleted ?? {} }, remote);
        // mergeLibraries already drops untouched starter projects when there are real ones.
        let projects = merged.projects;
        if (!projects.length) projects = [newProject()];
        const currentId = projects.some((p) => p.id === s.currentId) ? s.currentId : projects[0].id;
        return { projects, currentId, deleted: merged.deleted };
      }, false),
    [update],
  );

  const api = {
    ready: state !== null,
    undo,
    redo,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
    /** The syncable part of the state. */
    library,
    applyLibrary,
    projects: state?.projects ?? [],
    project,
    selectProject: (id: string) => update((s) => (s.currentId === id ? s : { ...s, currentId: id }), false),
    createProject: (name?: string) =>
      update((s) => {
        const p = newProject(name, project?.styleId);
        // A new project goes in the same folder as the one you're in.
        if (project?.folder) p.folder = project.folder;
        return { ...s, projects: [...s.projects, p], currentId: p.id };
      }),
    renameProject: (name: string) => updateProject((p) => ({ ...p, name })),
    setEmoji: (emoji: string) => updateProject((p) => withField(p, "emoji", emoji.slice(0, 16))),
    /** Puts the current project in a folder ("" takes it out). */
    setFolder: (folder: string) => updateProject((p) => withField(p, "folder", normalizeFolder(folder))),
    /** Renames or moves a whole folder, including folders inside it. */
    renameFolder: (from: string, to: string) =>
      update((s) => {
        const now = Date.now();
        let changed = false;
        const projects = s.projects.map((p) => {
          const next = renameFolderPath(p.folder, from, to);
          if (next === p.folder) return p;
          changed = true;
          return { ...withField(p, "folder", next), updatedAt: now };
        });
        return changed ? { ...s, projects } : s;
      }),
    deleteProject: (id: string) =>
      update((s) => {
        const rest = s.projects.filter((p) => p.id !== id);
        const deleted = { ...(s.deleted ?? {}), [id]: Date.now() };
        if (!rest.length) {
          const p = newProject();
          return { projects: [p], currentId: p.id, deleted };
        }
        return { projects: rest, currentId: s.currentId === id ? rest[0].id : s.currentId, deleted };
      }),
    duplicateProject: () =>
      update((s) => {
        if (!project) return s;
        const now = Date.now();
        const p: Project = {
          ...project,
          id: uid(),
          name: `${project.name} (copy)`,
          sources: project.sources.map((x) => ({ ...x, id: uid(), csl: { ...x.csl } })),
          createdAt: now,
          updatedAt: now,
        };
        p.sources.forEach((x) => (x.csl.id = x.id));
        return { ...s, projects: [...s.projects, p], currentId: p.id };
      }),
    /** Adds whole projects (from a backup file or a transfer link) as new projects. */
    importProjects: (incoming: (Pick<Project, "name" | "styleId" | "locale" | "sources"> & { folder?: string; emoji?: string })[]) =>
      update((s) => {
        const now = Date.now();
        const added: Project[] = incoming.map((p) => {
          const folder = typeof p.folder === "string" ? normalizeFolder(p.folder) : "";
          return {
            id: uid(),
            name: p.name || "Imported bibliography",
            styleId: p.styleId || DEFAULT_STYLE,
            locale: p.locale || "",
            ...(folder ? { folder } : {}),
            ...(typeof p.emoji === "string" && p.emoji ? { emoji: p.emoji.slice(0, 16) } : {}),
            sources: (p.sources ?? []).map((src) => {
              const id = uid();
              return { ...src, id, csl: { ...src.csl, id } };
            }),
            createdAt: now,
            updatedAt: now,
          };
        });
        if (!added.length) return s;
        // Drop the untouched starter project so a restore doesn't leave an empty one behind.
        const kept = s.projects.filter((p) => !(p.sources.length === 0 && s.projects.length === 1 && p.name === "My bibliography"));
        return { ...s, projects: [...kept, ...added], currentId: added[0].id };
      }),
    /** Empties this browser's copy (after signing out on a shared computer). */
    clearLocal: () => {
      // Forget the undo history too, so nothing can be brought back on a shared computer.
      const p = newProject();
      const s: State = { projects: [p], currentId: p.id, deleted: {} };
      save(s);
      setH({ s, past: [], future: [] });
    },
    setStyle: (styleId: string) => updateProject((p) => ({ ...p, styleId })),
    setLocale: (locale: string) => updateProject((p) => ({ ...p, locale })),
    /** Adds items and returns their new ids. */
    addItems: (items: CslItem[], origin?: Source["origin"]): string[] => {
      const now = Date.now();
      const added: Source[] = items.map((csl) => {
        const id = uid();
        return { id, csl: { ...csl, id }, addedAt: now, updatedAt: now, origin };
      });
      updateProject((p) => ({ ...p, sources: [...p.sources, ...added] }));
      return added.map((s) => s.id);
    },
    updateItem: (csl: CslItem) =>
      updateProject((p) => ({
        ...p,
        sources: p.sources.map((s) => (s.id === csl.id ? { ...s, csl, updatedAt: Date.now() } : s)),
      })),
    removeItems: (ids: string[]) => {
      const gone = new Set(ids);
      updateProject((p) => ({ ...p, sources: p.sources.filter((s) => !gone.has(s.id)) }));
    },
    /** Moves (or copies) sources from the current project into another one. */
    transferItems: (ids: string[], target: string | { newName: string }, keepCopy = false) =>
      update((s0) => {
        let s = s0;
        let targetId = typeof target === "string" ? target : "";
        if (typeof target !== "string") {
          const cur = s.projects.find((p) => p.id === s.currentId);
          const p = newProject(target.newName, cur?.styleId);
          s = { ...s, projects: [...s.projects, p] };
          targetId = p.id;
        }
        const from = s.projects.find((p) => p.id === s.currentId);
        if (!from || targetId === from.id) return s;
        const now = Date.now();
        const picked = new Set(ids);
        const moving = from.sources.filter((x) => picked.has(x.id));
        return {
          ...s,
          projects: s.projects.map((p) => {
            if (p.id === targetId) {
              // A copy needs fresh ids so the two projects don't share entries.
              const incoming = moving.map((x) => {
                const id = keepCopy ? uid() : x.id;
                return { ...x, id, csl: { ...x.csl, id }, updatedAt: now };
              });
              const have = new Set(p.sources.map((y) => y.id));
              return { ...p, sources: [...p.sources, ...incoming.filter((x) => !have.has(x.id))], updatedAt: now };
            }
            if (p.id === from.id && !keepCopy) return { ...p, sources: p.sources.filter((x) => !picked.has(x.id)), updatedAt: now };
            return p;
          }),
        };
      }),
    /** Moves a source one place earlier or later (the order numbered styles use). */
    moveItem: (id: string, delta: -1 | 1) =>
      updateProject((p) => {
        const i = p.sources.findIndex((x) => x.id === id);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= p.sources.length) return p;
        const sources = [...p.sources];
        [sources[i], sources[j]] = [sources[j], sources[i]];
        return { ...p, sources };
      }),
    restoreItems: (sources: Source[]) =>
      updateProject((p) => {
        const have = new Set(p.sources.map((x) => x.id));
        return { ...p, sources: [...p.sources, ...sources.filter((s) => !have.has(s.id))] };
      }),
  };
  return api;
}

export type Library = ReturnType<typeof useLibrary>;
