import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { __dict, translate } from "@/lib/i18n";

/** Every literal passed to t("…") anywhere in src. */
function keysInSource(): { key: string; file: string }[] {
  const out: { key: string; file: string }[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        if (name === "__tests__" || name === "i18n") continue;
        walk(p);
      } else if (/\.(ts|tsx)$/.test(name)) {
        const src = readFileSync(p, "utf8");
        // t("…"), t('…') and t(`…`) without ${}; also tx(...) aliases are not used.
        const re = /\bt\(\s*(["'`])((?:\\[\s\S]|(?!\1)[\s\S])*?)\1/g;
        for (const m of src.matchAll(re)) {
          if (m[1] === "`" && m[2].includes("${")) throw new Error(`Template literal with \${} passed to t() in ${p}: use {placeholders}`);
          out.push({ key: m[2].replace(/\\(["'`\\])/g, "$1").replace(/\\n/g, "\n"), file: p });
        }
      }
    }
  };
  walk(join(process.cwd(), "src"));
  return out;
}

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe("interface translations", () => {
  const keys = keysInSource();
  it("finds translated strings in the app", () => {
    expect(keys.length).toBeGreaterThan(50);
  });
  for (const lang of ["es", "pt"] as const) {
    it(`${lang}: every t() string has a translation with the same placeholders`, () => {
      const missing = [...new Set(keys.filter((k) => !(k.key in __dict[lang])).map((k) => `${k.key}  (${k.file.split("/src/")[1]})`))];
      expect(missing, `missing ${lang}`).toEqual([]);
      const bad = Object.entries(__dict[lang]).filter(([en, tr]) => holes(en) !== holes(tr) || !tr.trim());
      expect(bad, `placeholder mismatch ${lang}`).toEqual([]);
    });
  }
  it("falls back to English and fills placeholders", () => {
    expect(translate("es", "zz not a key {n}", { n: 3 })).toBe("zz not a key 3");
    expect(translate("en", "{n} selected", { n: 2 })).toBe("2 selected");
  });
});
