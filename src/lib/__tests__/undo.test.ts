import { describe, expect, it } from "vitest";
import { revive } from "@/lib/store";
import { mergeLibraries } from "@/lib/sync";
import type { Project } from "@/lib/types";

const proj = (id: string, t: number, n = 0): Project => ({ id, name: id, styleId: "apa", locale: "", sources: Array.from({ length: n }, (_, i) => ({ id: id + i, csl: { id: id + i, type: "book" }, addedAt: t, updatedAt: t })), createdAt: t, updatedAt: t });

describe("revive (undo/redo)", () => {
  it("undoing a project delete brings it back and survives sync", () => {
    const a = proj("a", 100, 2), b = proj("b", 100);
    const before = { projects: [a, b], currentId: "a", deleted: {} };
    const after = { projects: [b], currentId: "b", deleted: { a: 200 } };
    const undone = revive(before, after, 300);
    expect(undone.projects.map((p) => p.id)).toEqual(["a", "b"]);
    expect(undone.deleted?.a).toBeUndefined();
    expect(undone.projects[0].updatedAt).toBe(300);
    // The server still has the tombstone from before the undo.
    const merged = mergeLibraries({ projects: undone.projects, deleted: undone.deleted ?? {} }, { projects: [b], deleted: { a: 200 } });
    expect(merged.projects.some((p) => p.id === "a")).toBe(true);
  });
  it("undoing a new project removes it everywhere", () => {
    const a = proj("a", 100, 1), c = proj("c", 200, 1);
    const undone = revive({ projects: [a], currentId: "a", deleted: {} }, { projects: [a, c], currentId: "c", deleted: {} }, 300);
    expect(undone.projects.map((p) => p.id)).toEqual(["a"]);
    const merged = mergeLibraries({ projects: undone.projects, deleted: undone.deleted ?? {} }, { projects: [a, c], deleted: {} });
    expect(merged.projects.map((p) => p.id)).toEqual(["a"]);
  });
  it("an undone edit wins over the older server copy", () => {
    const a1 = proj("a", 100, 1), a2 = { ...proj("a", 200, 2) };
    const undone = revive({ projects: [a1], currentId: "a", deleted: {} }, { projects: [a2], currentId: "a", deleted: {} }, 300);
    const merged = mergeLibraries({ projects: undone.projects, deleted: undone.deleted ?? {} }, { projects: [a2], deleted: {} });
    expect(merged.projects[0].sources.length).toBe(1);
  });
});
