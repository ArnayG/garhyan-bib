import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "../engine";

const PAYLOADS = [
  `<img src=x onerror=alert(1)>`,
  `<i onmouseover="alert(1)">x</i>`,
  `<b title=">" onclick="alert(1)">x</b>`,
  `<a href="javascript:alert(1)">x</a>`,
  `<svg><script>alert(1)</script></svg>`,
  `<i style="background:url(javascript:alert(1))">x</i>`,
  `<iframe srcdoc="<script>alert(1)</script>"></iframe>`,
  `<scr<script>ipt>alert(1)</script>`,
  `<math><mtext><img src=x onerror=alert(1)></mtext></math>`,
  `<i style="x:expression(alert(1))">x</i>`,
  `<<i>i onclick=alert(1)>x`,
];

describe("sanitizeHtml", () => {
  it("keeps citation formatting", () => {
    expect(sanitizeHtml(`Smith. <i>Book</i>. <span style="font-variant:small-caps">Press</span>.`)).toBe(`Smith. <i>Book</i>. <span style="font-variant:small-caps">Press</span>.`);
  });
  it.each(PAYLOADS)("neutralises %s", (p) => {
    const out = sanitizeHtml(p);
    // Every tag left must be a formatting tag with at most a csl- class or a plain style.
    for (const tag of out.match(/<[^>]*>?/g) ?? []) {
      expect(tag).toMatch(/^<\/?(i|b|em|strong|span|sup|sub|div|br|u)( class="csl-[a-z -]+"| style="[a-z-]+:[a-z0-9 .,%-]+;?")?>$/);
    }
    // Leftover text may mention onclick=, but never inside a tag.
    expect(out.replace(/&lt;/g, "")).not.toMatch(/<[^>]*(on[a-z]+=|javascript:|url\()/i);
  });
});
