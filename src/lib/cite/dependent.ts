/**
 * Helpers for CSL "dependent" styles. A dependent style (e.g. "PLOS ONE",
 * "Turabian") contains only metadata plus a link to its independent parent;
 * it renders with the parent's formatting. Pure string functions so they run
 * in the route handler, the browser and node scripts alike.
 */

const STYLE_ID_RE = /^[a-z0-9-]+$/;

export function isValidStyleId(id: string): boolean {
  return id.length > 0 && id.length <= 200 && STYLE_ID_RE.test(id);
}

/** True when the XML is a dependent style (it links an independent parent). */
export function isDependentXml(xml: string): boolean {
  return /<link\b[^>]*rel="independent-parent"/.test(xml);
}

/** Parent style id from `<link rel="independent-parent" href=".../styles/<parent>"/>`. */
export function parentIdOf(xml: string): string | null {
  const links = xml.match(/<link\b[^>]*>/g) ?? [];
  for (const l of links) {
    if (!/rel="independent-parent"/.test(l)) continue;
    const href = /href="([^"]+)"/.exec(l)?.[1];
    if (!href) continue;
    const id = href.replace(/\/+$/, "").split("/").pop() ?? "";
    return isValidStyleId(id) ? id : null;
  }
  return null;
}

function infoTitle(xml: string): string | null {
  const info = /<info>([\s\S]*?)<\/info>/.exec(xml)?.[1] ?? "";
  return /<title>([\s\S]*?)<\/title>/.exec(info)?.[1] ?? null;
}

function defaultLocaleOf(xml: string): string | null {
  const styleTag = /<style\b[^>]*>/.exec(xml)?.[0] ?? "";
  return /default-locale="([^"]+)"/.exec(styleTag)?.[1] ?? null;
}

/**
 * Parent XML with the dependent's <title> (and <id>) and default-locale
 * applied, so the user sees e.g. "PLOS ONE" while rendering with the parent.
 */
export function applyDependent(parentXml: string, dependentXml: string): string {
  let out = parentXml;
  const title = infoTitle(dependentXml);
  if (title) {
    out = out.replace(/(<info>[\s\S]*?<title>)[\s\S]*?(<\/title>)/, (_m, a: string, b: string) => a + title + b);
  }
  const id = /<info>[\s\S]*?<id>([\s\S]*?)<\/id>/.exec(dependentXml)?.[1];
  if (id) out = out.replace(/(<info>[\s\S]*?<id>)[\s\S]*?(<\/id>)/, (_m, a: string, b: string) => a + id + b);
  const loc = defaultLocaleOf(dependentXml);
  if (loc) {
    out = out.replace(/<style\b[^>]*>/, (tag) =>
      /default-locale="/.test(tag)
        ? tag.replace(/default-locale="[^"]*"/, `default-locale="${loc}"`)
        : tag.replace(/<style\b/, `<style default-locale="${loc}"`),
    );
  }
  return out;
}
