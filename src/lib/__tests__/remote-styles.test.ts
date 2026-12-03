/**
 * A random sample of the full style catalog, loaded through the deployed
 * /api/style route (dependent styles resolved there), must render every source
 * type. Run with LIVE=1.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CiteEngine, type CiteLoader } from "../cite/engine";
import { nodeLoader } from "../cite/__tests__/nodeLoader";
import { TYPES } from "../fields";
import type { CslItem } from "../types";

const BASE = process.env.BIB_BASE ?? "https://garhyan-bib.vercel.app";
const index = JSON.parse(readFileSync(path.resolve(__dirname, "../../../public/csl/index.json"), "utf8")) as [string, string, number][];
const N = Number(process.env.SAMPLE ?? 40);
// Deterministic shuffle so failures are reproducible.
let seed = Number(process.env.SEED ?? 7);
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const sample = index.map((r) => r[0]).sort(() => rand() - 0.5).slice(0, N);

const loader: CiteLoader = {
  async style(id) {
    const r = await fetch(`${BASE}/api/style/${id}`);
    if (!r.ok) throw new Error(`style ${id}: HTTP ${r.status}`);
    return r.text();
  },
  locale: nodeLoader.locale,
};

const items: CslItem[] = TYPES.map((t, i) => ({
  id: `i${i}`, type: t.type, ...(t.preset ?? {}),
  title: `Zebra title ${i}`, author: [{ family: `Author${i}`, given: "Alex" }],
  "container-title": "Sample Container", publisher: "Sample Press", "publisher-place": "Boston",
  issued: { "date-parts": [[2021, 3, 4]] }, volume: "3", issue: "2", page: "10-20", URL: "https://example.org/x",
}));

describe.skipIf(process.env.LIVE !== "1")("remote styles", () => {
  it.each(sample)("%s", { timeout: 60000 }, async (id) => {
    const e = await CiteEngine.create(id, undefined, { loader, format: "text" });
    e.setItems(items);
    const bib = e.bibliography();
    expect(bib.errors ?? []).toEqual([]);
    for (const it of items) {
      const c = e.citation([{ id: it.id }]);
      expect(c.error, `${id} ${it.type}`).toBeFalsy();
      expect(c.text.trim(), `${id} ${it.type} citation`).not.toBe("");
    }
    if (e.info.hasBibliography) expect(bib.entries.length).toBeGreaterThan(items.length * 0.5);
  });
});
