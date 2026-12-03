import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http from "node:http";
import zlib from "node:zlib";
import type { AddressInfo } from "node:net";
import { isBlockedIp, safeFetch, validateUrl, SafeFetchError } from "../fetch";
import { lookup } from "../index";

describe("isBlockedIp", () => {
  const blocked = [
    "127.0.0.1", "127.1.2.3", "0.0.0.0", "10.0.0.1", "10.255.255.255", "172.16.0.1", "172.31.255.255", "192.168.1.1",
    "169.254.169.254", "100.64.0.1", "100.127.255.255", "192.0.2.5", "198.18.0.1", "224.0.0.1", "255.255.255.255",
    "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:169.254.169.254", "::127.0.0.1", "64:ff9b::a9fe:a9fe",
    "2002:7f00:0001::1", "fc00::1", "fd12:3456::1", "fe80::1", "fe80::1%lo0", "ff02::1", "2001:db8::1", "2001::1", "fec0::1",
    "not-an-ip", "",
  ];
  const allowed = ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.15.255.255", "172.32.0.0", "100.63.255.255", "2606:4700:4700::1111", "2a00:1450:4001:82a::200e", "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:0808:0808::1"];
  for (const ip of blocked) it(`blocks ${ip || "(empty)"}`, () => expect(isBlockedIp(ip)).toBe(true));
  for (const ip of allowed) it(`allows ${ip}`, () => expect(isBlockedIp(ip)).toBe(false));
});

describe("validateUrl", () => {
  const bad = [
    "http://localhost/", "http://LOCALHOST./admin", "http://foo.localhost/", "http://127.0.0.1/", "http://127.1/",
    "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://10.1.2.3/",
    "http://2130706433/", "http://0x7f000001/", "http://0177.0.0.1/", "http://192.168.0.1:80/", "http://metadata.google.internal/",
    "http://printer.local/", "http://intranet/", "https://example.com:8443/", "http://example.com:22/", "file:///etc/passwd",
    "ftp://example.com/x", "gopher://example.com/", "javascript:alert(1)", "http://user:pass@example.com/", "not a url",
    "http://[fd00::1]/", "http://100.100.100.200/",
  ];
  for (const u of bad) it(`rejects ${u}`, () => expect(() => validateUrl(u)).toThrow(SafeFetchError));
  for (const u of ["https://example.com/", "http://example.com:80/a", "https://example.com:443/b?c=1", "https://8.8.8.8/"]) {
    it(`accepts ${u}`, () => expect(validateUrl(u).href).toBeTruthy());
  }
});

describe("safeFetch", () => {
  let server: http.Server;
  let port = 0;
  let base = "";
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://x");
      if (u.pathname === "/to-metadata") return res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" }).end();
      if (u.pathname === "/to-private") return res.writeHead(301, { Location: "http://10.0.0.5/" }).end();
      if (u.pathname === "/to-localhost") return res.writeHead(307, { Location: `http://localhost:${port}/ok` }).end();
      if (u.pathname === "/to-v6") return res.writeHead(302, { Location: "http://[::1]/" }).end();
      if (u.pathname === "/to-decimal") return res.writeHead(302, { Location: "http://3232235777/" /* 192.168.1.1 */ }).end();
      if (u.pathname === "/to-file") return res.writeHead(302, { Location: "file:///etc/passwd" }).end();
      if (u.pathname === "/loop") return res.writeHead(302, { Location: `/loop?n=${Number(u.searchParams.get("n") ?? 0) + 1}` }).end();
      if (u.pathname === "/hop") return res.writeHead(302, { Location: "/ok" }).end();
      if (u.pathname === "/big") {
        res.writeHead(200, { "Content-Type": "text/html" });
        const chunk = Buffer.alloc(64 * 1024, "a");
        let n = 0;
        const write = () => {
          while (n < 100) {
            n++;
            if (!res.write(chunk)) return res.once("drain", write);
          }
          res.end();
        };
        return write();
      }
      if (u.pathname === "/gzip") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Encoding": "gzip" });
        return res.end(zlib.gzipSync("<title>héllo</title>"));
      }
      if (u.pathname === "/slow") return setTimeout(() => res.end("late"), 3000);
      res.writeHead(200, { "Content-Type": "text/html" }).end("<title>ok</title>");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as AddressInfo).port;
    base = `http://127.0.0.1:${port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));
  // The test server lives on loopback, so allow exactly it; everything else stays blocked.
  const test = () => ({ allowIps: ["127.0.0.1"], allowPorts: [port] });

  it("blocks the loopback test server without overrides", async () => {
    await expect(safeFetch(`${base}/ok`)).rejects.toMatchObject({ code: "blocked" });
  });
  it("fetches with the test override", async () => {
    const r = await safeFetch(`${base}/hop`, { test: test() });
    expect(r.status).toBe(200);
    expect(r.url).toBe(`${base}/ok`);
    expect(r.redirects).toHaveLength(1);
  });
  for (const p of ["/to-metadata", "/to-private", "/to-localhost", "/to-v6", "/to-decimal", "/to-file"]) {
    it(`re-checks redirects: ${p}`, async () => {
      await expect(safeFetch(`${base}${p}`, { test: test() })).rejects.toMatchObject({ code: "blocked" });
    });
  }
  it("caps redirects at 5", async () => {
    await expect(safeFetch(`${base}/loop`, { test: test() })).rejects.toMatchObject({ code: "too_many_redirects" });
  });
  it("caps the body size", async () => {
    const r = await safeFetch(`${base}/big`, { test: test(), maxBytes: 100_000 });
    expect(r.body.length).toBe(100_000);
    expect(r.truncated).toBe(true);
  });
  it("decompresses gzip", async () => {
    const r = await safeFetch(`${base}/gzip`, { test: test() });
    expect(r.body.toString("utf8")).toBe("<title>héllo</title>");
  });
  it("times out", async () => {
    await expect(safeFetch(`${base}/slow`, { test: test(), timeoutMs: 300 })).rejects.toMatchObject({ code: "timeout" });
  });
});

describe("lookup() refuses private URLs", () => {
  for (const q of ["http://localhost/", "http://127.0.0.1/admin", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://10.0.0.1/", "http://2130706433/"]) {
    it(q, async () => {
      const r = await lookup(q, "url");
      expect(r.items).toHaveLength(0);
      expect(r.error).toBeTruthy();
    });
  }
});

const LIVE = process.env.LIVE !== "0";
describe.skipIf(!LIVE)("DNS-level SSRF (live DNS)", () => {
  it("rejects a public hostname that resolves to 127.0.0.1", async () => {
    // localtest.me and its subdomains resolve to 127.0.0.1.
    await expect(safeFetch("http://localtest.me/")).rejects.toMatchObject({ code: "blocked" });
  }, 10000);
});
