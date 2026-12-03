import type { NextRequest } from "next/server";
import { lookup, isIdentifierKind, KINDS } from "../../../lib/lookup";
import type { IdentifierKind, LookupResponse } from "../../../lib/types";

// Upstreams are bounded at ~6s each and the whole lookup at ~9.5s.
export const maxDuration = 15;

function json(body: LookupResponse, status: number, cacheControl: string) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": cacheControl, "X-Content-Type-Options": "nosniff" },
  });
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const q = (params.get("q") ?? "").trim();
  const kindParam = params.get("kind");
  const kind = kindParam && (KINDS as readonly string[]).includes(kindParam) ? (kindParam as IdentifierKind) : undefined;

  if (!q) return json({ kind: "search", items: [], error: "Missing query: pass ?q=<URL, DOI, ISBN, PMID, arXiv ID or title>." }, 400, "no-store");
  if (q.length > 2000) return json({ kind: "search", items: [], error: "Query too long (max 2000 characters)." }, 400, "no-store");
  if (kindParam && !kind) return json({ kind: "search", items: [], error: `Unknown kind "${kindParam}".` }, 400, "no-store");

  let resp: LookupResponse;
  try {
    resp = await lookup(q, kind);
  } catch {
    resp = { kind: kind ?? "search", items: [], error: "Something went wrong looking that up. Please try again." };
  }

  let cache = "no-store";
  if (!resp.error && resp.items.length) {
    if (isIdentifierKind(resp.kind)) cache = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
    else if (resp.kind === "url") cache = "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400";
    else cache = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
  } else if (resp.error) {
    cache = "public, max-age=0, s-maxage=60";
  }
  return json(resp, 200, cache);
}
