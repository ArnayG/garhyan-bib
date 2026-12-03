/**
 * Every source type the editor offers × every bundled style: each must render
 * a bibliography entry (unless the style deliberately omits that type) and an
 * in-text citation without errors, and the entry must contain the title.
 */
import { describe, expect, it } from "vitest";
import { CiteEngine } from "../cite/engine";
import { BUNDLED_STYLE_IDS } from "../cite/bundled";
import { nodeLoader } from "../cite/__tests__/nodeLoader";
import { TYPES } from "../fields";
import type { CslItem } from "../types";

const SAMPLE: Record<string, unknown> = {
  "container-title": "Journal of Sample Studies",
  "collection-title": "Sample Series",
  publisher: "Sample Press",
  "publisher-place": "Boston, MA",
  edition: "2",
  volume: "12",
  issue: "3",
  page: "45-67",
  number: "7",
  section: "B",
  genre: "Sample genre",
  medium: "Video",
  dimensions: "12 min",
  version: "1.2.0",
  archive: "Sample Archive",
  archive_location: "Box 4",
  "archive-place": "Chicago, IL",
  authority: "Sample Authority",
  "event-title": "Sample Conference",
  "event-place": "Denver, CO",
  "reviewed-title": "The Reviewed Work",
  scale: "1:24,000",
  "chapter-number": "2",
  "number-of-pages": "320",
  ISBN: "9780262033848",
  ISSN: "0028-0836",
  PMID: "31452104",
  DOI: "10.1234/sample.5678",
  URL: "https://example.org/sample",
};

const DATES: Record<string, CslItem["issued"]> = {
  issued: { "date-parts": [[2021, 3, 4]] },
  accessed: { "date-parts": [[2024, 5, 6]] },
  "original-date": { "date-parts": [[1925]] },
  "event-date": { "date-parts": [[2021, 6, 1]] },
};

function sampleItem(key: string, i: number): CslItem {
  const def = TYPES.find((t) => t.key === key)!;
  const item: CslItem = { id: `item-${i}`, type: def.type, ...(def.preset ?? {}) };
  for (const f of def.fields) {
    if (f.key === "title") item.title = `Zebra title number ${i}`;
    else if (DATES[f.key]) item[f.key] = DATES[f.key];
    else if (SAMPLE[f.key] !== undefined && item[f.key] === undefined) item[f.key] = SAMPLE[f.key];
  }
  item[def.roles[0]] = [{ family: `Author${i}`, given: "Alex" }];
  if (def.roles.length > 1) item[def.roles[1]] = [{ family: `Second${i}`, given: "Blair" }];
  return item;
}

const items = TYPES.map((t, i) => sampleItem(t.key, i));

describe.each(BUNDLED_STYLE_IDS)("%s", (styleId) => {
  it("renders every source type", { timeout: 60000 }, async () => {
    const e = await CiteEngine.create(styleId, undefined, { loader: nodeLoader, format: "text" });
    e.setItems(items);
    const bib = e.bibliography();
    const problems: string[] = [];
    if (bib.errors?.length) problems.push(...bib.errors.map((x) => `${x.id}: ${x.message}`));
    const byId = new Map(bib.entries.map((x) => [x.id, x]));
    for (const it of items) {
      const entry = byId.get(it.id);
      const cite = e.citation([{ id: it.id, locator: "12", label: "page" }]);
      if (cite.error) problems.push(`${it.type} cite: ${cite.error}`);
      if (!cite.text.trim()) problems.push(`${it.type}: empty in-text citation`);
      if (!entry) continue; // style omits this type from the bibliography (e.g. Chicago reference works); UI lists it separately
      if (entry.error) problems.push(`${it.type}: ${entry.error}`);
      const num = it.id.split("-")[1];
      if (!new RegExp(`zebra title number ${num}`, "i").test(entry.text) && !/(legal_case|legislation|bill|treaty|regulation|hearing|personal_communication|interview|classic|patent)/.test(it.type)) {
        problems.push(`${it.type}: title missing → ${entry.text.slice(0, 140)}`);
      }
    }
    // Most types must actually appear in the bibliography.
    expect(bib.entries.length, `${styleId} lists only ${bib.entries.length} of ${items.length}`).toBeGreaterThan(items.length * 0.6);
    expect(problems, problems.join("\n")).toEqual([]);
  });
});
