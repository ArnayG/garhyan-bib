/**
 * The signed-in user's synced library. PUT merges the browser's copy with the
 * stored one (per project, newest edit wins) and returns the result.
 */
import { kv } from "@/lib/server/db";
import { badOrigin, currentUser, json } from "@/lib/server/http";
import { isLibrary, mergeLibraries, type Library } from "@/lib/sync";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4_000_000;

async function stored(userId: string): Promise<Library> {
  const raw = await kv().get(`lib:${userId}`);
  if (!raw) return { projects: [], deleted: {} };
  try {
    const parsed = JSON.parse(raw);
    return isLibrary(parsed) ? { projects: parsed.projects, deleted: parsed.deleted ?? {} } : { projects: [], deleted: {} };
  } catch {
    return { projects: [], deleted: {} };
  }
}

export async function GET() {
  try {
    const { user } = await currentUser();
    if (!user) return json({ error: "Sign in first." }, 401);
    return json({ library: await stored(user.id) });
  } catch {
    return json({ error: "Couldn't load your library." }, 503);
  }
}

export async function PUT(req: Request) {
  if (badOrigin(req)) return json({ error: "Bad request." }, 403);
  try {
    const { user } = await currentUser();
    if (!user) return json({ error: "Sign in first." }, 401);
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: "This library is too big to sync. Export a backup instead." }, 413);
    let incoming: unknown;
    try {
      incoming = JSON.parse(text)?.library;
    } catch {
      return json({ error: "Bad request." }, 400);
    }
    if (!isLibrary(incoming)) return json({ error: "Bad request." }, 400);
    const merged = mergeLibraries(await stored(user.id), { projects: incoming.projects, deleted: incoming.deleted ?? {} });
    const out = JSON.stringify(merged);
    if (out.length > MAX_BYTES) return json({ error: "This library is too big to sync. Export a backup instead." }, 413);
    await kv().set(`lib:${user.id}`, out);
    return json({ library: merged });
  } catch {
    return json({ error: "Couldn't save to your account." }, 503);
  }
}
