// STUB — replaced by the full implementation. Signatures are the contract.
import type { CslItem } from "../types";
export function titleSimilarity(a: string, b: string): number { return a.toLowerCase() === b.toLowerCase() ? 1 : 0; }
export function findDuplicate(item: CslItem, items: CslItem[]): string | undefined {
  return items.find((x) => (item.DOI && x.DOI === item.DOI) || (item.URL && x.URL === item.URL))?.id;
}
