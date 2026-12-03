/**
 * Merging two copies of a library (this browser and the account, or two
 * devices). Projects are compared one by one: the most recently edited copy
 * wins, and a project deleted somewhere stays deleted unless it was edited
 * again after the deletion.
 */
import type { Project } from "./types";

export type Library = { projects: Project[]; deleted: Record<string, number> };

export function mergeLibraries(a: Library, b: Library): Library {
  const deleted: Record<string, number> = { ...a.deleted };
  for (const [id, t] of Object.entries(b.deleted ?? {})) deleted[id] = Math.max(deleted[id] ?? 0, t);
  const byId = new Map<string, Project>();
  for (const list of [a.projects ?? [], b.projects ?? []]) {
    for (const p of list) {
      if (!p || typeof p.id !== "string") continue;
      const cur = byId.get(p.id);
      if (!cur || (p.updatedAt ?? 0) > (cur.updatedAt ?? 0)) byId.set(p.id, p);
    }
  }
  let projects = [...byId.values()]
    .filter((p) => !(deleted[p.id] && deleted[p.id] >= (p.updatedAt ?? 0)))
    .sort((x, y) => (x.createdAt ?? 0) - (y.createdAt ?? 0));
  // Each new browser starts with an empty "My bibliography"; don't let those pile up next to real projects.
  const real = projects.filter((p) => !isBlankStarter(p));
  if (real.length) projects = real;
  // Keep tombstones for 90 days.
  const cutoff = Date.now() - 90 * 24 * 3600 * 1000;
  for (const [id, t] of Object.entries(deleted)) if (t < cutoff) delete deleted[id];
  return { projects, deleted };
}

/** The untouched project a new browser starts with. */
export function isBlankStarter(p: Project): boolean {
  return p.sources.length === 0 && p.name === "My bibliography" && p.createdAt === p.updatedAt;
}

/** Loose shape check for libraries coming from the network or storage. */
export function isLibrary(x: unknown): x is Library {
  if (!x || typeof x !== "object") return false;
  const l = x as Library;
  return Array.isArray(l.projects) && l.projects.every((p) => p && typeof p.id === "string" && Array.isArray(p.sources)) && (l.deleted === undefined || typeof l.deleted === "object");
}
