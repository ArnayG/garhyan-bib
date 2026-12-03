"use client";
/**
 * Moving a project to another device without an account: the project is
 * compressed into the link's #fragment, which browsers never send to a server.
 */
import type { Project } from "./types";

function toB64Url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function projectToLink(p: Project): Promise<string> {
  const json = JSON.stringify({ v: 1, name: p.name, styleId: p.styleId, locale: p.locale, items: p.sources.map((s) => s.csl) });
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream("deflate-raw"));
  return `${location.origin}/#p=${toB64Url(packed)}`;
}

export type Transferred = { name: string; styleId: string; locale: string; items: Project["sources"][number]["csl"][] };

export async function linkToProject(hash: string): Promise<Transferred | null> {
  const m = hash.match(/[#&]p=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const raw = await pipe(fromB64Url(m[1]), new DecompressionStream("deflate-raw"));
    const data = JSON.parse(new TextDecoder().decode(raw));
    if (data?.v !== 1 || !Array.isArray(data.items)) return null;
    return { name: String(data.name || "Shared bibliography"), styleId: String(data.styleId || "apa"), locale: String(data.locale ?? ""), items: data.items };
  } catch {
    return null;
  }
}

/** A full backup file of every project. */
export function backupJson(projects: Project[]): string {
  return JSON.stringify({ app: "bib.garhyan.com", v: 1, exportedAt: new Date().toISOString(), projects }, null, 2);
}

export function parseBackup(text: string): Project[] | null {
  try {
    const d = JSON.parse(text);
    if (d?.app === "bib.garhyan.com" && Array.isArray(d.projects)) return d.projects as Project[];
  } catch {}
  return null;
}
