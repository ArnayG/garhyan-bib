import { readFile } from "node:fs/promises";
import path from "node:path";
import { applyDependent, isValidStyleId, parentIdOf } from "@/lib/cite/dependent";
import { BUNDLED_STYLES } from "@/lib/cite/bundled";
import styleIndex from "../../../../../public/csl/index.json";

/**
 * GET /api/style/<id> → CSL XML for any style in public/csl/index.json.
 * Dependent styles are resolved to their independent parent, with the
 * dependent's title and default-locale applied.
 */

const RAW = "https://raw.githubusercontent.com/citation-style-language/styles/master";
const CACHE = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000";
const FETCH_TIMEOUT_MS = 8000;

type IndexRow = [id: string, title: string, dependent: 0 | 1, format: string, fields: string[]];
let indexMap: Map<string, IndexRow> | null = null;

/** The index is imported statically so it is always inside the function bundle. */
function loadIndex(): Map<string, IndexRow> {
  indexMap ??= new Map((styleIndex as unknown as IndexRow[]).map((r) => [r[0], r]));
  return indexMap;
}

/** A bundled copy from public/csl/styles: local file system first, then our own static origin. */
async function bundled(id: string, origin: string): Promise<string | null> {
  if (!BUNDLED_STYLES.has(id)) return null;
  try {
    return await readFile(path.join(process.cwd(), "public/csl/styles", `${id}.csl`), "utf8");
  } catch {
    try {
      const res = await fetch(new URL(`/csl/styles/${id}.csl`, origin), { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      return res.ok ? await res.text() : null;
    } catch {
      return null;
    }
  }
}

async function fetchCsl(p: string): Promise<string | null> {
  const res = await fetch(`${RAW}/${p}.csl`, { next: { revalidate: 604800 }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) } as RequestInit);
  if (!res.ok) return null;
  const text = await res.text();
  return /<style\b/.test(text) ? text : null;
}

async function independent(id: string, origin: string): Promise<string | null> {
  return (await bundled(id, origin)) ?? (await fetchCsl(id));
}

function xml(body: string): Response {
  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": CACHE },
  });
}

function notFound(msg: string): Response {
  return new Response(msg, { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id: rawId } = await ctx.params;
  const id = rawId.replace(/\.csl$/, "");
  if (!isValidStyleId(id)) return notFound("Invalid style id");

  const origin = new URL(req.url).origin;
  const row = loadIndex().get(id);
  if (!row) return notFound("Unknown style");

  try {
    if (!row[2]) {
      const body = await independent(id, origin);
      return body ? xml(body) : notFound("Style not found upstream");
    }
    const dep = (await bundled(id, origin)) ?? (await fetchCsl(`dependent/${id}`));
    if (!dep) return notFound("Style not found upstream");
    // A bundled copy may already be resolved (contains a bibliography/citation).
    if (/<citation\b/.test(dep)) return xml(dep);
    const parentId = parentIdOf(dep);
    if (!parentId) return notFound("Dependent style has no parent");
    const parent = await independent(parentId, origin);
    if (!parent) return notFound("Parent style not found upstream");
    return xml(applyDependent(parent, dep));
  } catch {
    return new Response("Upstream fetch failed", { status: 502 });
  }
}
