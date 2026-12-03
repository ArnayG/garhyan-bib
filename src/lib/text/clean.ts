// STUB — replaced by the full implementation. Signatures are the contract.
import type { CslItem } from "../types";
export type CleanContext = { url?: string; siteName?: string };
export function cleanItem(item: CslItem, _ctx: CleanContext = {}): CslItem { return item; }
export type FieldWarning = { field: string; message: string };
export function itemWarnings(_item: CslItem): FieldWarning[] { return []; }
