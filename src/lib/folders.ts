/**
 * Project folders. A project's folder is a path like "School/History";
 * folders exist while they hold at least one project, so there's nothing to
 * create or clean up separately.
 */
import type { Project } from "./types";

/** Tidies a typed folder path: trims each part, drops empty parts, caps length. */
export function normalizeFolder(raw: string): string {
  return raw
    .split("/")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("/")
    .slice(0, 120);
}

export type FolderNode = { path: string; name: string; folders: FolderNode[]; projects: Project[]; count: number };

/** Groups projects into a folder tree. Folders sort by name; projects keep their order. */
export function folderTree(projects: Project[]): FolderNode {
  const root: FolderNode = { path: "", name: "", folders: [], projects: [], count: 0 };
  for (const p of projects) {
    let node = root;
    root.count++;
    const parts = normalizeFolder(p.folder ?? "").split("/").filter(Boolean);
    let path = "";
    for (const part of parts) {
      path = path ? `${path}/${part}` : part;
      let next = node.folders.find((f) => f.name === part);
      if (!next) {
        next = { path, name: part, folders: [], projects: [], count: 0 };
        node.folders.push(next);
      }
      next.count++;
      node = next;
    }
    node.projects.push(p);
  }
  const sort = (n: FolderNode) => {
    n.folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    n.folders.forEach(sort);
  };
  sort(root);
  return root;
}

/** Every folder path in use, including parents, sorted. */
export function allFolders(projects: Project[]): string[] {
  const set = new Set<string>();
  for (const p of projects) {
    const parts = normalizeFolder(p.folder ?? "").split("/").filter(Boolean);
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/"));
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}

/** Moves a folder (and everything inside it) to a new path, or out of folders when "" is given. */
export function renameFolderPath(folder: string | undefined, from: string, to: string): string | undefined {
  const f = normalizeFolder(folder ?? "");
  if (f !== from && !f.startsWith(from + "/")) return folder;
  const rest = f.slice(from.length).replace(/^\//, "");
  const next = normalizeFolder([to, rest].filter(Boolean).join("/"));
  return next || undefined;
}
