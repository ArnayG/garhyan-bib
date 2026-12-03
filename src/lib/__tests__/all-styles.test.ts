/**
 * Every style in the catalog (all 10,871, from a local clone of
 * github.com/citation-style-language/styles) × every source type the editor
 * offers. Run with STYLES_DIR=<clone> SHARD=i SHARDS=n.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyDependent, parentIdOf } from "../cite/dependent";
import { CiteEngine, type CiteLoader } from "../cite/engine";
import { nodeLoader } from "../cite/__tests__/nodeLoader";
import { TYPES } from "../fields";
import type { CslItem } from "../types";

const DIR = process.env.STYLES_DIR ?? "";
const SHARD = Number(process.env.SHARD ?? 0);
const SHARDS = Number(process.env.SHARDS ?? 1);
const index = JSON.parse(readFileSync(path.resolve(__dirname, "../../../public/csl/index.json"), "utf8")) as [string, string, number][];
const BUNDLED = path.resolve(__dirname, "../../../public/csl/styles");

function styleXml(id: string): string {
  const bundled = path.join(BUNDLED, `${id}.csl`);
  if (existsSync(bundled)) return readFileSync(bundled, "utf8");
  const indep = path.join(DIR, `${id}.csl`);
  if (existsSync(indep)) return readFileSync(indep, "utf8");
  const dep = readFileSync(path.join(DIR, "dependent", `${id}.csl`), "utf8");
  const parent = parentIdOf(dep);
  if (!parent) throw new Error(`${id}: dependent style without a parent`);
  return applyDependent(styleXml(parent), dep);
}

const loader: CiteLoader = { style: async (id) => styleXml(id), locale: nodeLoader.locale };

const items: CslItem[] = TYPES.map((t, i) => ({
  id: `i${i}`, type: t.type, ...(t.preset ?? {}),
  title: `Zebra title ${i}`, author: [{ family: `Author${i}`, given: "Alex" }], editor: [{ family: `Editor${i}`, given: "Blair" }],
  "container-title": "Sample Container", publisher: "Sample Press", "publisher-place": "Boston",
  issued: { "date-parts": [[2021, 3, 4]] }, accessed: { "date-parts": [[2024, 5, 6]] }, volume: "3", issue: "2", page: "110-125",
  number: "7", edition: "2", URL: "https://example.org/x", DOI: "10.1234/abc.5678",
}));

const ids = index.map((r) => r[0]).filter((_, i) => i % SHARDS === SHARD);

describe.skipIf(!DIR)(`all styles, shard ${SHARD + 1}/${SHARDS}`, () => {
  it(`renders ${ids.length} styles`, { timeout: 3_600_000 }, async () => {
    const failures: string[] = [];
    for (const id of ids) {
      try {
        const e = await CiteEngine.create(id, undefined, { loader, format: "text" });
        e.setItems(items);
        const bib = e.bibliography();
        for (const err of bib.errors ?? []) failures.push(`${id} bib ${err.id}: ${err.message}`);
        for (const it of items) {
          const c = e.citation([{ id: it.id, locator: "12", label: "page" }]);
          if (c.error) failures.push(`${id} cite ${it.type}: ${c.error}`);
          else if (!c.text.trim()) failures.push(`${id} cite ${it.type}: empty`);
        }
        // Some styles (German legal, note styles) list only certain types in the bibliography on purpose;
        // the app shows the rest in the omitted-sources section. Only an empty bibliography is a failure.
        if (e.info.hasBibliography && bib.entries.length === 0) failures.push(`${id}: empty bibliography`);
      } catch (err) {
        failures.push(`${id} load: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    writeFileSync(`/tmp/all-styles-${SHARD}.txt`, failures.join("\n"));
    expect(failures.length, failures.slice(0, 20).join("\n")).toBe(0);
  });
});
