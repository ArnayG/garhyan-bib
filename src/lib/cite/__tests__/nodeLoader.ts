import { readFileSync } from "node:fs";
import path from "node:path";
import type { CiteLoader } from "../engine";
import { resolveLocaleCode, type LocalesJson } from "../styles";

const CSL_DIR = path.resolve(__dirname, "../../../../public/csl");
const locales = JSON.parse(readFileSync(path.join(CSL_DIR, "locales.json"), "utf8")) as LocalesJson;

/** Loads bundled styles and locales from disk (node tests). */
export const nodeLoader: CiteLoader = {
  async style(id) {
    return readFileSync(path.join(CSL_DIR, "styles", `${id}.csl`), "utf8");
  },
  async locale(lang) {
    const code = resolveLocaleCode(lang, locales);
    return readFileSync(path.join(CSL_DIR, "locales", `locales-${code}.xml`), "utf8");
  },
};

export const CSL_PATH = CSL_DIR;
