import "server-only";
/**
 * Password hashing with scrypt (memory-hard, built into Node). Only the salt
 * and derived key are stored; the password itself is never stored or logged.
 * Format: scrypt$N$r$p$saltB64$keyB64
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

const N = 2 ** 15;
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 128 * N * R * 2;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const opts: ScryptOptions = { N: n, r, p, maxmem: MAXMEM };
    scryptCb(password.normalize("NFKC"), salt, KEYLEN, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  if (!n || !r || !p || n > 2 ** 20) return false;
  const salt = Buffer.from(parts[4], "base64");
  const expected = Buffer.from(parts[5], "base64");
  const key = await scrypt(password, salt, n, r, p);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** A real hash to check against when the user doesn't exist, so timing doesn't reveal which usernames exist. */
let dummy: Promise<string> | null = null;
export function dummyHash(): Promise<string> {
  return (dummy ??= hashPassword(randomBytes(12).toString("hex")));
}

const COMMON = new Set(
  "password password1 password123 12345678 123456789 1234567890 qwertyui qwerty123 iloveyou 11111111 00000000 abcdefgh abc12345 letmein1 welcome1 sunshine princess football baseball superman trustno1 passw0rd starwars whatever dragon123 monkey123 1q2w3e4r q1w2e3r4 zaq12wsx asdfghjk qwertyuiop".split(" "),
);

/** Why a password is rejected at sign-up, or null if it's fine. */
export function passwordProblem(password: string, username: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password.length > 200) return "That password is too long.";
  const lower = password.toLowerCase();
  if (username.length >= 3 && lower.includes(username.toLowerCase())) return "Don't include your username in your password.";
  if (/^(.)\1+$/.test(password) || COMMON.has(lower)) return "That password is too common. Pick another.";
  return null;
}
