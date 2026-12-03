import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../../../app/api/lookup/route";

const req = (qs: string) => new NextRequest(`http://localhost/api/lookup${qs}`);

describe("GET /api/lookup", () => {
  it("400s on missing q", async () => {
    const r = await GET(req(""));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBeTruthy();
  });
  it("400s on too-long q", async () => {
    const r = await GET(req(`?q=${"a".repeat(2001)}`));
    expect(r.status).toBe(400);
  });
  it("400s on unknown kind", async () => {
    expect((await GET(req("?q=x&kind=bogus"))).status).toBe(400);
  });
  it("returns an error body (not 500) for blocked URLs", async () => {
    const r = await GET(req(`?q=${encodeURIComponent("http://169.254.169.254/latest/meta-data/")}`));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.items).toEqual([]);
    expect(body.error).toMatch(/private/i);
    expect(r.headers.get("cache-control")).not.toMatch(/s-maxage=86400/);
  });
  it.skipIf(process.env.LIVE === "0")("caches identifier lookups for a day", async () => {
    const r = await GET(req("?q=10.1038/nature14539"));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toMatch(/s-maxage=86400/);
    expect((await r.json()).items[0].DOI).toBe("10.1038/nature14539");
  }, 20000);
});
