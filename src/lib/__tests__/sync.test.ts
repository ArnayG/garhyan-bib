import { describe, expect, it } from "vitest";
import { mergeLibraries } from "../sync";
import type { Project } from "../types";

const p = (id: string, updatedAt: number, name = id): Project => ({ id, name, styleId: "apa", locale: "", sources: [], createdAt: 1, updatedAt });

describe("mergeLibraries", () => {
  it("keeps the newer copy of each project", () => {
    const m = mergeLibraries({ projects: [p("a", 5, "old"), p("b", 1)], deleted: {} }, { projects: [p("a", 9, "new"), p("c", 2)], deleted: {} });
    expect(m.projects.map((x) => x.id).sort()).toEqual(["a", "b", "c"]);
    expect(m.projects.find((x) => x.id === "a")!.name).toBe("new");
  });
  it("honors deletions unless edited later", () => {
    const now = Date.now();
    const m = mergeLibraries({ projects: [p("a", now - 10), p("b", now + 10)], deleted: {} }, { projects: [], deleted: { a: now, b: now } });
    expect(m.projects.map((x) => x.id)).toEqual(["b"]);
    expect(m.deleted.a).toBe(now);
  });
});

describe("blank starter projects", () => {
  const starter = (id: string, t: number) => ({ id, name: "My bibliography", styleId: "apa", locale: "", sources: [], createdAt: t, updatedAt: t });
  it("drops untouched starters when real projects exist", () => {
    const real = { ...starter("r", 1), name: "Thesis", updatedAt: 5 };
    const m = mergeLibraries({ projects: [starter("a", 2)], deleted: {} }, { projects: [real, starter("b", 3)], deleted: {} });
    expect(m.projects.map((p) => p.id)).toEqual(["r"]);
  });
  it("keeps a starter when it's the only project, and keeps renamed or edited ones", () => {
    expect(mergeLibraries({ projects: [starter("a", 2)], deleted: {} }, { projects: [], deleted: {} }).projects).toHaveLength(1);
    const touched = { ...starter("t", 2), updatedAt: 9 };
    expect(mergeLibraries({ projects: [touched], deleted: {} }, { projects: [{ ...starter("r", 1), name: "X" }], deleted: {} }).projects.map((p) => p.id)).toEqual(["r", "t"]);
  });
});
