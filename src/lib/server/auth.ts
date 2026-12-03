import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { kv } from "./db";
import { dummyHash, hashPassword, passwordProblem, verifyPassword } from "./password";

export const SESSION_COOKIE = "bib_session";
export const SESSION_DAYS = 60;
const SESSION_TTL = SESSION_DAYS * 24 * 3600;

export type User = { id: string; username: string; google?: boolean; hasPassword?: boolean; email?: string };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function normalizeUsername(raw: string): string {
  return raw.normalize("NFKC").trim().toLowerCase();
}

export function usernameProblem(name: string): string | null {
  if (name.length < 3) return "Usernames need at least 3 characters.";
  if (name.length > 64) return "That username is too long.";
  if (!/^[a-z0-9._@+-]+$/.test(name)) return "Use letters, numbers, and . _ - @ + only.";
  return null;
}

/** Fixed-window rate limit. Returns true when the action is allowed. */
export async function rateLimit(bucket: string, limit: number, windowSec: number): Promise<boolean> {
  const key = `rl:${bucket}`;
  const n = await kv().incr(key);
  if (n === 1) await kv().expire(key, windowSec);
  return n <= limit;
}

export async function createUser(rawName: string, password: string): Promise<{ user?: User; error?: string }> {
  const username = normalizeUsername(rawName);
  const bad = usernameProblem(username) ?? passwordProblem(password, username);
  if (bad) return { error: bad };
  const id = randomBytes(12).toString("hex");
  const passwordHash = await hashPassword(password);
  // Claim the username atomically so two sign-ups can't both get it.
  const claimed = await kv().set(`uname:${username}`, id, { nx: true });
  if (!claimed) return { error: "That username is taken." };
  await kv().hset(`user:${id}`, { username, passwordHash, createdAt: String(Date.now()) });
  return { user: { id, username } };
}

export async function checkLogin(rawName: string, password: string): Promise<User | null> {
  const username = normalizeUsername(rawName);
  const id = await kv().get(`uname:${username}`);
  const rec = id ? await kv().hgetall(`user:${id}`) : null;
  if (!id || !rec?.passwordHash) {
    // Same work as a real check, so response time doesn't reveal which usernames exist.
    await verifyPassword(password, await dummyHash());
    return null;
  }
  return (await verifyPassword(password, rec.passwordHash)) ? { id, username: rec.username } : null;
}

export async function changePassword(userId: string, current: string, next: string): Promise<string | null> {
  const rec = await kv().hgetall(`user:${userId}`);
  if (!rec?.username) return "Account not found.";
  // Accounts made with Google can add a password; everyone else must confirm the current one.
  if (rec.passwordHash && !(await verifyPassword(current, rec.passwordHash))) return "Your current password is wrong.";
  const bad = passwordProblem(next, rec.username);
  if (bad) return bad;
  // Bumping the session version signs out every other device (see sessionUser).
  await kv().hset(`user:${userId}`, { passwordHash: await hashPassword(next), sv: String(Number(rec.sv ?? 0) + 1) });
  return null;
}

/**
 * Creates a session and returns the raw token for the cookie. Only its hash is
 * stored, together with the account's session version at the time.
 */
export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const rec = await kv().hgetall(`user:${userId}`);
  await kv().set(`sess:${sha256(token)}`, `${userId}:${rec?.sv ?? "0"}`, { ex: SESSION_TTL });
  return token;
}

export async function sessionUser(token: string | undefined): Promise<User | null> {
  if (!token || token.length > 200) return null;
  const raw = await kv().get(`sess:${sha256(token)}`);
  if (!raw) return null;
  // Sessions made before versioning have no ":<version>" and count as version 0.
  const [id, sv = "0"] = String(raw).split(":");
  const rec = await kv().hgetall(`user:${id}`);
  if (rec && (rec.sv ?? "0") !== sv) return null;
  return rec?.username ? { id, username: rec.username, google: !!rec.google, hasPassword: !!rec.passwordHash, email: rec.email || undefined } : null;
}

export async function endSession(token: string | undefined) {
  if (token) await kv().del(`sess:${sha256(token)}`);
}

/** Removes the account record, its username claim and its synced library. */
export async function removeAccount(user: User) {
  const rec = await kv().hgetall(`user:${user.id}`);
  const keys = [`user:${user.id}`, `uname:${user.username}`, `lib:${user.id}`];
  if (rec?.google) keys.push(`google:${rec.google}`);
  await kv().del(...keys);
}
