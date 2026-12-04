"use client";
import type { FolderNode } from "@/lib/folders";
import { useT } from "@/lib/i18n";

type Props = {
  node: FolderNode;
  depth: number;
  currentId: string;
  /** The open project's folder, which always shows open. */
  currentFolder: string;
  openFolders: Set<string>;
  projectName: (name: string) => string;
  onPick: (id: string) => void;
  onToggle: (path: string) => void;
  onRename: (path: string) => void;
};

/** One level of the projects menu: its projects, then folders that open in place. */
export default function FolderItems({ node, depth, currentId, currentFolder, openFolders, projectName, onPick, onToggle, onRename }: Props) {
  const t = useT();
  const pad = { paddingLeft: 10 + depth * 16 };
  return (
    <>
      {node.projects.map((p) => (
        <button key={p.id} type="button" role="menuitem" className={p.id === currentId ? "current" : ""} style={pad} onClick={() => onPick(p.id)}>
          {p.emoji && <span className="p-emoji" aria-hidden>{p.emoji}</span>}{projectName(p.name)} <span style={{ color: "var(--faint)" }}>· {p.sources.length}</span>
        </button>
      ))}
      {node.folders.map((f) => {
        const open = openFolders.has(f.path) || currentFolder === f.path || currentFolder.startsWith(f.path + "/");
        return (
          <div key={f.path} className="folder-row-wrap">
            <div className="folder-row">
              <button type="button" className="folder-toggle" aria-expanded={open} style={pad} onClick={() => onToggle(f.path)}>
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden className={open ? "open" : ""}><path d="m9 6 6 6-6 6" /></svg>
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                <span className="fname">{f.name}</span> <span style={{ color: "var(--faint)" }}>· {f.count}</span>
              </button>
              <button type="button" className="folder-rename" aria-label={t("Rename folder {path}", { path: f.path })} title={t("Rename folder")} onClick={() => onRename(f.path)}>
                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
              </button>
            </div>
            {open && (
              <FolderItems
                node={f}
                depth={depth + 1}
                currentId={currentId}
                currentFolder={currentFolder}
                openFolders={openFolders}
                projectName={projectName}
                onPick={onPick}
                onToggle={onToggle}
                onRename={onRename}
              />
            )}
          </div>
        );
      })}
    </>
  );
}
