/** Google sends the browser back here with ?code&state. */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSession, SESSION_COOKIE, SESSION_DAYS } from "@/lib/server/auth";
import { configured } from "@/lib/server/db";
import { finishGoogle, googleAccount, googleConfigured, OAUTH_COOKIE } from "@/lib/server/google";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => {
    const res = NextResponse.redirect(new URL(`/?${q}`, url), 303);
    res.cookies.set(OAUTH_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  if (!configured() || !googleConfigured()) return back("auth_error=unavailable");
  if (url.searchParams.get("error")) return back("auth_error=cancelled");
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!code || code.length > 2000) return back("auth_error=state");
  try {
    const cookieState = (await cookies()).get(OAUTH_COOKIE)?.value;
    const g = await finishGoogle(code, state, cookieState);
    if ("error" in g) return back(`auth_error=${g.error}`);
    const user = await googleAccount(g);
    if (!user) return back("auth_error=account");
    const token = await createSession(user.id);
    const res = back("signed_in=google");
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 24 * 3600 });
    return res;
  } catch {
    return back("auth_error=unavailable");
  }
}
