import { beforeEach, describe, expect, it } from "vitest";
import { checkLogin, createSession, createUser, endSession, rateLimit, removeAccount, sessionUser, changePassword } from "../auth";
import { setKV, type KV } from "../db";

/** In-memory stand-in for Redis, for tests only. */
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

let store: ReturnType<typeof memoryKV>;
beforeEach(() => { store = memoryKV(); setKV(store); });

describe("accounts", () => {
  it("creates users and never stores the password", async () => {
    const { user, error } = await createUser("Alice", "correct horse battery");
    expect(error).toBeUndefined();
    expect(user!.username).toBe("alice");
    const raw = JSON.stringify(store.dump());
    expect(raw).not.toContain("correct horse battery");
    expect(raw).toMatch(/scrypt\$32768\$8\$1\$/);
  });
  it("rejects duplicate, weak and bad usernames", async () => {
    await createUser("bob", "a good password");
    expect((await createUser("BOB", "another password")).error).toMatch(/taken/);
    expect((await createUser("carol", "short")).error).toMatch(/8 characters/);
    expect((await createUser("dave", "password123")).error).toMatch(/common/);
    expect((await createUser("x", "a good password")).error).toMatch(/3 characters/);
    expect((await createUser("has space", "a good password")).error).toMatch(/letters/);
  });
  it("checks passwords", async () => {
    await createUser("erin", "my long password");
    expect(await checkLogin("ERIN", "my long password")).toMatchObject({ username: "erin" });
    expect(await checkLogin("erin", "wrong password!")).toBeNull();
    expect(await checkLogin("nobody", "my long password")).toBeNull();
  });
  it("stores only a hash of the session token", async () => {
    const { user } = await createUser("frank", "my long password");
    const token = await createSession(user!.id);
    expect(JSON.stringify(store.dump())).not.toContain(token);
    expect(await sessionUser(token)).toMatchObject({ username: "frank" });
    expect(await sessionUser(token + "x")).toBeNull();
    await endSession(token);
    expect(await sessionUser(token)).toBeNull();
  });
  it("signs out other devices when the password changes", async () => {
    const { user } = await createUser("hank", "first password!");
    const laptop = await createSession(user!.id);
    const phone = await createSession(user!.id);
    expect(await sessionUser(phone)).not.toBeNull();
    expect(await changePassword(user!.id, "first password!", "second password!")).toBeNull();
    expect(await sessionUser(laptop)).toBeNull();
    expect(await sessionUser(phone)).toBeNull();
    const fresh = await createSession(user!.id);
    expect(await sessionUser(fresh)).toMatchObject({ username: "hank" });
  });
  it("keeps sessions made before versioning valid", async () => {
    const { user } = await createUser("ivy", "first password!");
    const { createHash } = await import("node:crypto");
    await store.set(`sess:${createHash("sha256").update("legacy-token").digest("hex")}`, user!.id);
    expect(await sessionUser("legacy-token")).toMatchObject({ username: "ivy" });
  });
  it("changes passwords and deletes accounts", async () => {
    const { user } = await createUser("gina", "first password!");
    expect(await changePassword(user!.id, "nope", "second password!")).toMatch(/wrong/);
    expect(await changePassword(user!.id, "first password!", "second password!")).toBeNull();
    expect(await checkLogin("gina", "second password!")).not.toBeNull();
    await removeAccount(user!);
    expect(await checkLogin("gina", "second password!")).toBeNull();
    expect((await createUser("gina", "a new password!")).user).toBeTruthy();
  });
  it("rate limits", async () => {
    for (let i = 0; i < 3; i++) expect(await rateLimit("t", 3, 60)).toBe(true);
    expect(await rateLimit("t", 3, 60)).toBe(false);
  });
});

describe("toRecord", () => {
  it("turns Redis's flat HGETALL reply into an object", async () => {
    const { toRecord } = await import("../db");
    expect(toRecord(["username", "bob", "passwordHash", "x"])).toEqual({ username: "bob", passwordHash: "x" });
    expect(toRecord([])).toBe(null);
    expect(toRecord(null)).toBe(null);
    expect(toRecord({ a: 1 })).toEqual({ a: "1" });
  });
});
