/** Starts "Sign in with Google": redirects to Google with a one-time state. */
import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/server/auth";
import { configured } from "@/lib/server/db";
import { beginGoogle, googleConfigured, OAUTH_COOKIE, redirectUri } from "@/lib/server/google";
import { clientIp, currentUser } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const home = new URL("/", req.url);
  const fail = (why: string) => NextResponse.redirect(new URL(`/?auth_error=${why}`, home), 303);
  if (!configured() || !googleConfigured()) return fail("unavailable");
  const redirect = redirectUri(req);
  if (!redirect) return fail("host");
  try {
    if (!(await rateLimit(`google:${clientIp(req)}`, 30, 900))) return fail("busy");
    const { user } = await currentUser();
    const { url, state } = await beginGoogle(redirect, user?.id ?? null);
    const res = NextResponse.redirect(url, 303);
    res.cookies.set(OAUTH_COOKIE, state, { httpOnly: true, secure: redirect.startsWith("https:"), sameSite: "lax", path: "/api/auth/google", maxAge: 600 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch {
    return fail("unavailable");
  }
}
