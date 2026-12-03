/**
 * Accounts. GET returns the signed-in user. POST takes
 * { action: "signup" | "login" | "logout" | "password" | "delete", ... }.
 * Passwords are only ever compared against scrypt hashes and are never logged
 * or returned.
 */
import { changePassword, checkLogin, createSession, createUser, endSession, normalizeUsername, rateLimit, removeAccount } from "@/lib/server/auth";
import { configured } from "@/lib/server/db";
import { googleConfigured } from "@/lib/server/google";
import { badOrigin, clearSessionCookie, clientIp, currentUser, json, setSessionCookie } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!configured()) return json({ configured: false, google: false, user: null });
  const google = googleConfigured();
  try {
    const { user } = await currentUser();
    return json({ configured: true, google, user: user ? { username: user.username, google: !!user.google, hasPassword: !!user.hasPassword, email: user.email } : null });
  } catch {
    return json({ configured: true, google, user: null, error: "Couldn't reach the account service." }, 503);
  }
}

type Body = { action?: string; username?: string; password?: string; newPassword?: string; confirm?: string };

export async function POST(req: Request) {
  if (!configured()) return json({ error: "Accounts aren't available right now." }, 503);
  if (badOrigin(req)) return json({ error: "Bad request." }, 403);
  let body: Body;
  try {
    const text = await req.text();
    if (text.length > 4000) return json({ error: "Bad request." }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "Bad request." }, 400);
  }
  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";
  const ip = clientIp(req);

  try {
    switch (body.action) {
      case "signup": {
        if (!(await rateLimit(`signup:${ip}`, 6, 3600))) return json({ error: "Too many new accounts from here. Try again later." }, 429);
        const { user, error } = await createUser(username, password);
        if (!user) return json({ error }, 400);
        await setSessionCookie(await createSession(user.id));
        return json({ user: { username: user.username } });
      }
      case "login": {
        const name = normalizeUsername(username);
        const okIp = await rateLimit(`login-ip:${ip}`, 30, 900);
        const okUser = await rateLimit(`login-user:${name}`, 10, 900);
        if (!okIp || !okUser) return json({ error: "Too many attempts. Wait 15 minutes and try again." }, 429);
        const user = await checkLogin(name, password);
        if (!user) return json({ error: "Wrong username or password." }, 401);
        await setSessionCookie(await createSession(user.id));
        return json({ user: { username: user.username } });
      }
      case "logout": {
        const { token } = await currentUser();
        await endSession(token);
        await clearSessionCookie();
        return json({ ok: true });
      }
      case "password": {
        const { user } = await currentUser();
        if (!user) return json({ error: "Sign in first." }, 401);
        if (!(await rateLimit(`pw:${user.id}`, 10, 900))) return json({ error: "Too many attempts. Try again later." }, 429);
        const err = await changePassword(user.id, password, typeof body.newPassword === "string" ? body.newPassword : "");
        if (err) return json({ error: err }, 400);
        // Other devices are now signed out; keep this one signed in with a fresh session.
        const { token } = await currentUser();
        await endSession(token);
        await setSessionCookie(await createSession(user.id));
        return json({ ok: true });
      }
      case "delete": {
        const { user, token } = await currentUser();
        if (!user) return json({ error: "Sign in first." }, 401);
        if (!(await rateLimit(`del:${user.id}`, 10, 900))) return json({ error: "Too many attempts. Try again later." }, 429);
        if (user.hasPassword) {
          if (!(await checkLogin(user.username, password))) return json({ error: "Wrong password." }, 401);
        } else if (normalizeUsername(typeof body.confirm === "string" ? body.confirm : "") !== user.username) {
          return json({ error: "Type your username to confirm." }, 400);
        }
        await removeAccount(user);
        await endSession(token);
        await clearSessionCookie();
        return json({ ok: true });
      }
      default:
        return json({ error: "Bad request." }, 400);
    }
  } catch {
    return json({ error: "Something went wrong. Try again." }, 500);
  }
}
