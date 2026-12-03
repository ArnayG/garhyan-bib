"use client";
/**
 * Bibliographies live in this browser's localStorage. No accounts, nothing on
 * a server. Every read and write is guarded so a blocked or full storage
 * never breaks the page.
 */
import { useCallback, useEffect, useRef, useState } from "react";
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

export function newProject(name = "My bibliography", styleId = DEFAULT_STYLE): Project {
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

function save(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

export function useLibrary() {
  const [state, setState] = useState<State | null>(null);
  const ready = useRef(false);

  useEffect(() => {
    // Reading localStorage has to wait until after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(load());
    ready.current = true;
    // Keep tabs in sync.
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setState(load());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((fn: (s: State) => State) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      save(next);
      return next;
    });
  }, []);

  const project = state?.projects.find((p) => p.id === state.currentId) ?? null;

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
      }),
    [update],
  );

  const api = {
    ready: state !== null,
    /** The syncable part of the state. */
    library: state ? ({ projects: state.projects, deleted: state.deleted ?? {} } as SyncLibrary) : null,
    applyLibrary,
    projects: state?.projects ?? [],
    project,
    selectProject: (id: string) => update((s) => ({ ...s, currentId: id })),
    createProject: (name?: string) =>
      update((s) => {
        const p = newProject(name, project?.styleId);
        return { ...s, projects: [...s.projects, p], currentId: p.id };
      }),
    renameProject: (name: string) => updateProject((p) => ({ ...p, name })),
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
    importProjects: (incoming: Pick<Project, "name" | "styleId" | "locale" | "sources">[]) =>
      update((s) => {
        const now = Date.now();
        const added: Project[] = incoming.map((p) => ({
          id: uid(),
          name: p.name || "Imported bibliography",
          styleId: p.styleId || DEFAULT_STYLE,
          locale: p.locale || "",
          sources: (p.sources ?? []).map((src) => {
            const id = uid();
            return { ...src, id, csl: { ...src.csl, id } };
          }),
          createdAt: now,
          updatedAt: now,
        }));
        if (!added.length) return s;
        // Drop the untouched starter project so a restore doesn't leave an empty one behind.
        const kept = s.projects.filter((p) => !(p.sources.length === 0 && s.projects.length === 1 && p.name === "My bibliography"));
        return { ...s, projects: [...kept, ...added], currentId: added[0].id };
      }),
    /** Empties this browser's copy (after signing out on a shared computer). */
    clearLocal: () =>
      update(() => {
        const p = newProject();
        return { projects: [p], currentId: p.id, deleted: {} };
      }),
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
    removeItems: (ids: string[]) =>
      updateProject((p) => ({ ...p, sources: p.sources.filter((s) => !ids.includes(s.id)) })),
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
        const moving = from.sources.filter((x) => ids.includes(x.id));
        return {
          ...s,
          projects: s.projects.map((p) => {
            if (p.id === targetId) {
              // A copy needs fresh ids so the two projects don't share entries.
              const incoming = moving.map((x) => {
                const id = keepCopy ? uid() : x.id;
                return { ...x, id, csl: { ...x.csl, id }, updatedAt: now };
              });
              return { ...p, sources: [...p.sources, ...incoming.filter((x) => !p.sources.some((y) => y.id === x.id))], updatedAt: now };
            }
            if (p.id === from.id && !keepCopy) return { ...p, sources: p.sources.filter((x) => !ids.includes(x.id)), updatedAt: now };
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
      updateProject((p) => ({ ...p, sources: [...p.sources, ...sources.filter((s) => !p.sources.some((x) => x.id === s.id))] })),
  };
  return api;
}

export type Library = ReturnType<typeof useLibrary>;
