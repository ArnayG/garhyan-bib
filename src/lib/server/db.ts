import "server-only";
/**
 * Account storage in Upstash Redis (provisioned through the Vercel Marketplace).
 * Keys:
 *   user:<id>        hash { username, passwordHash, createdAt }
 *   uname:<name>     user id (lowercased username)
 *   sess:<sha256>    user id, expires with the session
 *   lib:<id>         the user's synced library (JSON)
 *   rl:<bucket>      rate-limit counters
 */
import { Redis } from "@upstash/redis";

export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, opts?: { ex?: number; nx?: boolean }): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  hset(key: string, value: Record<string, string>): Promise<unknown>;
  hgetall(key: string): Promise<Record<string, string> | null>;
}

let client: KV | null = null;

function env() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return { url, token };
}

export function configured(): boolean {
  if (client) return true;
  const { url, token } = env();
  return !!url && !!token;
}

export function kv(): KV {
  if (client) return client;
  const { url, token } = env();
  if (!url || !token) throw new Error("Accounts aren't set up on this server.");
  const redis = new Redis({ url, token, automaticDeserialization: false });
  client = {
    get: (k) => redis.get<string>(k),
    set: (k, v, o) => (o?.ex && o.nx ? redis.set(k, v, { ex: o.ex, nx: true }) : o?.ex ? redis.set(k, v, { ex: o.ex }) : o?.nx ? redis.set(k, v, { nx: true }) : redis.set(k, v)),
    del: (...keys) => redis.del(...keys),
    incr: (k) => redis.incr(k),
    expire: (k, s) => redis.expire(k, s),
    hset: (k, v) => redis.hset(k, v),
    // Without automatic deserialization the client hands back Redis's flat [field, value, ...] reply.
    hgetall: async (k) => toRecord(await redis.hgetall(k)),
  };
  return client;
}

export function toRecord(raw: unknown): Record<string, string> | null {
  if (raw == null) return null;
  if (Array.isArray(raw)) {
    if (!raw.length) return null;
    const out: Record<string, string> = {};
    for (let i = 0; i + 1 < raw.length; i += 2) out[String(raw[i])] = String(raw[i + 1]);
    return out;
  }
  if (typeof raw === "object") {
    const entries = Object.entries(raw as Record<string, unknown>);
    return entries.length ? Object.fromEntries(entries.map(([k, v]) => [k, String(v)])) : null;
  }
  return null;
}

/** Swap in another store (tests). */
export function setKV(k: KV | null) {
  client = k;
}
