import { describe, expect, it } from "vitest";
import { CiteEngine } from "../engine";
import { nodeLoader } from "./nodeLoader";

describe("edited items re-render", () => {
  it("reflects changes to an item with the same id", async () => {
    const e = await CiteEngine.create("modern-language-association", undefined, { loader: nodeLoader, format: "text" });
    const base = { id: "w", type: "webpage" as const, title: "First title", "container-title": "Site", issued: { "date-parts": [[2020]] } };
    e.setItems([base]);
    expect(e.bibliography().entries[0].text).toContain("First Title");
    e.setItems([{ ...base, title: "Second title" }]);
    expect(e.bibliography().entries[0].text).toContain("Second Title");
    expect(e.citation([{ id: "w" }]).text).toContain("Second");
  });
});
