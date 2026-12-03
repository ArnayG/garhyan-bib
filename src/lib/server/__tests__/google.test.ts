import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkLogin, changePassword, createUser, removeAccount, sessionUser, createSession } from "../auth";
import { setKV, type KV } from "../db";
import { beginGoogle, finishGoogle, googleAccount } from "../google";

function memoryKV(): KV & { dump(): Record<string, unknown> } {
  const m = new Map<string, unknown>();
  return {
    async get(k) { return (m.get(k) as string) ?? null; },
    async set(k, v, o) { if (o?.nx && m.has(k)) return null; m.set(k, v); return "OK"; },
    async del(...ks) { ks.forEach((k) => m.delete(k)); return ks.length; },
    async incr(k) { const n = Number(m.get(k) ?? 0) + 1; m.set(k, String(n)); return n; },
    async expire() { return 1; },
    async hset(k, v) { m.set(k, { ...((m.get(k) as object) ?? {}), ...v }); return 1; },
    async hgetall(k) { return (m.get(k) as Record<string, string>) ?? null; },
    dump() { return Object.fromEntries(m); },
  };
}

const CLIENT = "test-client.apps.googleusercontent.com";
const jwt = (claims: Record<string, unknown>) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
let store: ReturnType<typeof memoryKV>;

function mockGoogle(claims: (nonce: string) => Record<string, unknown>) {
  const calls: URLSearchParams[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = new URLSearchParams(String(init.body));
    calls.push(body);
    return new Response(JSON.stringify({ id_token: jwt(claims(nonceOf())) }), { status: 200 });
  });
  return calls;
}
let lastUrl = "";
const nonceOf = () => new URL(lastUrl).searchParams.get("nonce")!;
async function start(link: string | null = null) {
  const r = await beginGoogle("https://bib.garhyan.com/api/auth/google/callback", link);
  lastUrl = r.url;
  return r.state;
}
const good = (nonce: string) => ({ iss: "https://accounts.google.com", aud: CLIENT, sub: "1234567890", exp: Date.now() / 1000 + 300, nonce, email: "ada.lovelace@gmail.com", email_verified: true, given_name: "Ada" });

beforeEach(() => {
  store = memoryKV();
  setKV(store);
  process.env.GOOGLE_CLIENT_ID = CLIENT;
  process.env.GOOGLE_CLIENT_SECRET = "secret";
});
afterEach(() => vi.unstubAllGlobals());

describe("Sign in with Google", () => {
  it("builds a PKCE request with state and nonce", async () => {
    await start();
    const u = new URL(lastUrl);
    expect(u.origin).toBe("https://accounts.google.com");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("state")!.length).toBeGreaterThan(30);
    expect(u.searchParams.get("nonce")!.length).toBeGreaterThan(20);
    expect(u.searchParams.get("scope")).toBe("openid email profile");
  });
  it("rejects a state that doesn't match this browser's cookie", async () => {
    const state = await start();
    mockGoogle(good);
    expect(await finishGoogle("code", state, "someone-elses-state")).toEqual({ error: "state" });
    expect(await finishGoogle("code", state, undefined)).toEqual({ error: "state" });
  });
  it("accepts a valid round trip once, sends the PKCE verifier, and refuses a replay", async () => {
    const state = await start();
    const calls = mockGoogle(good);
    const g = await finishGoogle("code", state, state);
    expect(g).toMatchObject({ sub: "1234567890", email: "ada.lovelace@gmail.com" });
    expect(calls[0].get("code_verifier")!.length).toBeGreaterThan(40);
    expect(calls[0].get("client_secret")).toBe("secret");
    expect(await finishGoogle("code", state, state)).toEqual({ error: "expired" });
  });
  it("rejects tokens for another app, the wrong nonce, the wrong issuer, or expired", async () => {
    for (const bad of [
      (n: string) => ({ ...good(n), aud: "other-app" }),
      (n: string) => ({ ...good(n), nonce: n + "x" }),
      (n: string) => ({ ...good(n), iss: "https://evil.example" }),
      (n: string) => ({ ...good(n), exp: Date.now() / 1000 - 10 }),
    ]) {
      const state = await start();
      mockGoogle(bad);
      expect(await finishGoogle("code", state, state)).toEqual({ error: "token" });
    }
  });
  it("creates one account per Google identity with a readable username", async () => {
    const a = await googleAccount({ sub: "g1", email: "ada.lovelace@gmail.com", link: "" });
    const b = await googleAccount({ sub: "g1", email: "ada.lovelace@gmail.com", link: "" });
    expect(a!.id).toBe(b!.id);
    expect(a!.username).toBe("ada.lovelace");
    const c = await googleAccount({ sub: "g2", email: "ada.lovelace@yahoo.com", link: "" });
    expect(c!.username).toBe("ada.lovelace2");
    const s = await sessionUser(await createSession(a!.id));
    expect(s).toMatchObject({ google: true, hasPassword: false, email: "ada.lovelace@gmail.com" });
  });
  it("Google-only accounts can't be signed into with an empty password, and can add one", async () => {
    const a = await googleAccount({ sub: "g1", email: "ada@gmail.com", link: "" });
    expect(await checkLogin(a!.username, "")).toBeNull();
    expect(await changePassword(a!.id, "", "a brand new passphrase")).toBeNull();
    expect(await checkLogin(a!.username, "a brand new passphrase")).toMatchObject({ id: a!.id });
  });
  it("links Google to the signed-in account instead of making a new one", async () => {
    const { user } = await createUser("grace", "a good long password");
    const g = await googleAccount({ sub: "g9", email: "grace@gmail.com", link: user!.id });
    expect(g!.id).toBe(user!.id);
    expect(await googleAccount({ sub: "g9", link: "" })).toMatchObject({ id: user!.id });
  });
  it("deleting the account removes the Google link", async () => {
    const a = await googleAccount({ sub: "g1", email: "ada@gmail.com", link: "" });
    await removeAccount(a!);
    expect(store.dump()["google:g1"]).toBeUndefined();
    const again = await googleAccount({ sub: "g1", email: "ada@gmail.com", link: "" });
    expect(again!.id).not.toBe(a!.id);
  });
});
