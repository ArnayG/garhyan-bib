import { describe, expect, it } from "vitest";
import { allFolders, folderTree, normalizeFolder, renameFolderPath } from "@/lib/folders";
import type { Project } from "@/lib/types";

const p = (id: string, folder?: string): Project => ({ id, name: id, styleId: "apa", locale: "", sources: [], createdAt: 1, updatedAt: 1, ...(folder ? { folder } : {}) });

describe("folders", () => {
  it("normalizes typed paths", () => {
    expect(normalizeFolder("  School //  History  ")).toBe("School/History");
    expect(normalizeFolder("/ / ")).toBe("");
  });
  it("builds a nested tree with counts", () => {
    const t = folderTree([p("a"), p("b", "School/History"), p("c", "School"), p("d", "Work"), p("e", "school 2")]);
    expect(t.projects.map((x) => x.id)).toEqual(["a"]);
    expect(t.folders.map((f) => f.name)).toEqual(["School", "school 2", "Work"]);
    const school = t.folders[0];
    expect(school.count).toBe(2);
    expect(school.projects.map((x) => x.id)).toEqual(["c"]);
    expect(school.folders[0].path).toBe("School/History");
    expect(t.count).toBe(5);
  });
  it("lists folders with parents", () => {
    expect(allFolders([p("a", "School/History"), p("b", "Work")])).toEqual(["School", "School/History", "Work"]);
  });
  it("renames a folder and its subfolders only", () => {
    expect(renameFolderPath("School/History", "School", "Uni")).toBe("Uni/History");
    expect(renameFolderPath("School", "School", "Uni")).toBe("Uni");
    expect(renameFolderPath("Schoolwork", "School", "Uni")).toBe("Schoolwork");
    expect(renameFolderPath("School/History", "School", "")).toBe("History");
    expect(renameFolderPath("School", "School", "")).toBeUndefined();
  });
});
