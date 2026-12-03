import "server-only";
/**
 * "Sign in with Google" using the OAuth 2.0 authorization-code flow with PKCE,
 * a one-time state bound to the browser by an HttpOnly cookie, and an OpenID
 * nonce. Only Google's stable account id (`sub`) is stored; Google tokens are
 * used once and dropped.
 */
import { createHash, randomBytes } from "node:crypto";
import { kv } from "./db";
import { normalizeUsername, usernameProblem, type User } from "./auth";

export const OAUTH_COOKIE = "bib_oauth";
const TTL = 600;

export function googleConfigured(): boolean {
  return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
}

const ALLOWED_HOSTS = ["bib.garhyan.com", "garhyan-bib.vercel.app"];

/** The callback URL for this request's host. Only known hosts are allowed. */
export function redirectUri(req: Request): string | null {
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").toLowerCase();
  if (ALLOWED_HOSTS.includes(host)) return `https://${host}/api/auth/google/callback`;
  // Local development only (production builds need BIB_ALLOW_LOCAL_OAUTH=1 to test locally).
  if (/^localhost(:\d+)?$/.test(host) && (process.env.NODE_ENV !== "production" || process.env.BIB_ALLOW_LOCAL_OAUTH === "1")) return `http://${host}/api/auth/google/callback`;
  return null;
}

const b64url = (b: Buffer) => b.toString("base64url");

/** Starts a sign-in: stores the PKCE verifier and nonce under a fresh state and returns Google's URL. */
export async function beginGoogle(redirect: string, linkUserId: string | null): Promise<{ url: string; state: string }> {
  const state = b64url(randomBytes(32));
  const verifier = b64url(randomBytes(48));
  const nonce = b64url(randomBytes(24));
  await kv().set(`oauth:${state}`, JSON.stringify({ verifier, nonce, redirect, link: linkUserId ?? "" }), { ex: TTL });
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirect,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, state };
}

type Claims = { iss?: string; aud?: string; sub?: string; exp?: number; nonce?: string; email?: string; email_verified?: boolean; given_name?: string; name?: string };

function decodeIdToken(t: string): Claims | null {
  const part = t.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/** Checks the state, swaps the code for an ID token, and returns the Google identity. */
export async function finishGoogle(code: string, state: string, cookieState: string | undefined): Promise<{ sub: string; email?: string; name?: string; link: string } | { error: string }> {
  if (!state || !cookieState || state.length > 100 || state !== cookieState) return { error: "state" };
  const raw = await kv().get(`oauth:${state}`);
  await kv().del(`oauth:${state}`); // one use only
  if (!raw) return { error: "expired" };
  const saved = JSON.parse(raw) as { verifier: string; nonce: string; redirect: string; link: string };

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: saved.redirect,
      grant_type: "authorization_code",
      code_verifier: saved.verifier,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { error: "exchange" };
  const tok = (await res.json()) as { id_token?: string };
  // The ID token came straight from Google's token endpoint over TLS, so its
  // claims can be trusted without checking the signature (OpenID Connect Core 3.1.3.7).
  const c = tok.id_token ? decodeIdToken(tok.id_token) : null;
  if (!c?.sub) return { error: "token" };
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") return { error: "token" };
  if (c.aud !== process.env.GOOGLE_CLIENT_ID) return { error: "token" };
  if (!c.exp || c.exp * 1000 < Date.now()) return { error: "token" };
  if (c.nonce !== saved.nonce) return { error: "token" };
  return { sub: c.sub, email: c.email_verified ? c.email : undefined, name: c.given_name ?? c.name, link: saved.link };
}

async function freeUsername(email?: string, name?: string): Promise<string> {
  const seed = normalizeUsername((email?.split("@")[0] ?? name ?? "reader").replace(/[^a-zA-Z0-9._-]/g, ""));
  const base = usernameProblem(seed) ? `reader${seed}`.slice(0, 40) : seed.slice(0, 40);
  for (let i = 0; i < 25; i++) {
    const candidate = i === 0 ? base : `${base}${i + 1}`;
    if (!(await kv().get(`uname:${candidate}`))) return candidate;
  }
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/** Finds or creates the account for a Google identity, or links it to the signed-in account. */
export async function googleAccount(g: { sub: string; email?: string; name?: string; link: string }): Promise<User | null> {
  const existing = await kv().get(`google:${g.sub}`);
  if (existing) {
    const rec = await kv().hgetall(`user:${existing}`);
    if (rec?.username) return { id: existing, username: rec.username };
    await kv().del(`google:${g.sub}`); // stale link to a deleted account
  }
  if (g.link) {
    const rec = await kv().hgetall(`user:${g.link}`);
    if (rec?.username && !rec.google) {
      const claimed = await kv().set(`google:${g.sub}`, g.link, { nx: true });
      if (claimed) {
        await kv().hset(`user:${g.link}`, { google: g.sub, ...(g.email ? { email: g.email } : {}) });
        return { id: g.link, username: rec.username };
      }
    }
  }
  const id = randomBytes(12).toString("hex");
  if (!(await kv().set(`google:${g.sub}`, id, { nx: true }))) {
    const other = await kv().get(`google:${g.sub}`);
    const rec = other ? await kv().hgetall(`user:${other}`) : null;
    return other && rec?.username ? { id: other, username: rec.username } : null;
  }
  for (let i = 0; i < 5; i++) {
    const username = await freeUsername(g.email, g.name);
    if (await kv().set(`uname:${username}`, id, { nx: true })) {
      await kv().hset(`user:${id}`, { username, passwordHash: "", google: g.sub, ...(g.email ? { email: g.email } : {}), createdAt: String(Date.now()) });
      return { id, username };
    }
  }
  await kv().del(`google:${g.sub}`);
  return null;
}
