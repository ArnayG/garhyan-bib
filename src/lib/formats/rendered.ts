/**
 * Rendered bibliographies (citeproc output) and conversion of citeproc's HTML into
 * formatting runs shared by the .docx, .rtf and HTML exporters.
 */

export type RenderedBibliography = {
  entries: { id: string; html: string; text: string }[];
  /** e.g. "References", "Works Cited", "Bibliography" */
  title: string;
  format: {
    hangingIndent: boolean;
    /** 1 or 2 */
    lineSpacing: number;
    /** Blank lines between entries (citeproc entryspacing). */
    entrySpacing: number;
    secondFieldAlign?: false | "flush" | "margin";
  };
  fontFamily?: string;
  fontSizePt?: number;
  /** Heading look. Defaults: centered; bold when the title is "References" (APA), plain otherwise (MLA, Chicago). */
  titleStyle?: { bold?: boolean; align?: "center" | "left" };
};

export type Run = {
  text: string;
  italic?: boolean;
  bold?: boolean;
  smallCaps?: boolean;
  underline?: boolean;
  sup?: boolean;
  sub?: boolean;
  href?: string;
  /** A tab (between the number and the text in numeric styles). `text` is "\t". */
  tab?: boolean;
  /** A line break inside the entry. `text` is "\n". */
  br?: boolean;
};

export type EntryParagraph = {
  /** Number/label column for numeric styles (from csl-left-margin), else undefined. */
  label?: Run[];
  body: Run[];
};

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", thinsp: " ", ensp: " ",
  emsp: " ", zwj: "‍", zwnj: "‌", shy: "­", laquo: "«", raquo: "»", copy: "©",
  reg: "®", trade: "™", sect: "§", para: "¶", middot: "·", deg: "°", times: "×", eacute: "é",
  egrave: "è", aacute: "á", agrave: "à", ouml: "ö", uuml: "ü", auml: "ä", szlig: "ß", ccedil: "ç",
  ntilde: "ñ", oacute: "ó", iacute: "í", uacute: "ú",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : all; } catch { return all; }
    }
    return NAMED[e] ?? NAMED[e.toLowerCase()] ?? all;
  });
}

type Fmt = Omit<Run, "text" | "tab" | "br">;

const URL_RE = /\bhttps?:\/\/[^\s<>"]+/g;

function styleToFmt(style: string, fmt: Fmt): Fmt {
  const out = { ...fmt };
  for (const decl of style.split(";")) {
    const [k0, v0] = decl.split(":");
    if (!k0 || v0 === undefined) continue;
    const k = k0.trim().toLowerCase();
    const v = v0.trim().toLowerCase();
    if (k === "font-style") out.italic = v === "italic" || v === "oblique";
    else if (k === "font-weight") out.bold = v === "bold" || v === "bolder" || +v >= 600;
    else if (k === "font-variant") out.smallCaps = v.includes("small-caps");
    else if (k === "text-decoration" || k === "text-decoration-line") out.underline = v.includes("underline");
    else if (k === "vertical-align") { out.sup = v === "super" || v === "sup"; out.sub = v === "sub"; }
  }
  return out;
}

/** Parse one citeproc entry's HTML into runs (label column split out for numeric styles). */
export function htmlToParagraph(html: string, opts: { autoLink?: boolean } = {}): EntryParagraph {
  const autoLink = opts.autoLink !== false;
  const label: Run[] = [];
  const body: Run[] = [];
  let target = body;
  type Frame = { tag: string; fmt: Fmt; role?: "label" | "body" | "entry" | "block" };
  const stack: Frame[] = [{ tag: "#root", fmt: {} }];
  const fmt = () => stack[stack.length - 1].fmt;
  const push = (text: string) => {
    if (!text) return;
    const f = fmt();
    const runs = target;
    const prev = runs[runs.length - 1];
    if (prev && !prev.tab && !prev.br && sameFmt(prev, f)) { prev.text += text; return; }
    runs.push({ text, ...clean(f) });
  };
  const tokens = html.match(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+|</g) ?? [];
  for (const tok of tokens) {
    if (tok.startsWith("<!--")) continue;
    const m = tok.match(/^<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>$/);
    if (!m) { push(decodeEntities(tok).replace(/[\t\r\n ]+/g, " ")); continue; }
    const [, closing, tagRaw, attrs, selfClose] = m;
    const tag = tagRaw.toLowerCase();
    if (tag === "br") { target.push({ text: "\n", br: true }); continue; }
    if (closing) {
      // pop to the matching tag
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) {
          const fr = stack[i];
          stack.length = i;
          if (fr.role === "label") target = body;
          if (fr.role === "block" && body.length) body.push({ text: "\n", br: true });
          break;
        }
      }
      continue;
    }
    if (selfClose || tag === "img" || tag === "hr" || tag === "meta") continue;
    const attr = (name: string) => {
      const am = attrs.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
      return am ? decodeEntities(am[2] ?? am[3] ?? am[4] ?? "") : undefined;
    };
    let f: Fmt = { ...fmt() };
    let role: Frame["role"];
    const cls = attr("class") ?? "";
    switch (tag) {
      case "i": case "em": case "cite": case "var": f.italic = true; break;
      case "b": case "strong": f.bold = true; break;
      case "u": case "ins": f.underline = true; break;
      case "sup": f.sup = true; f.sub = false; break;
      case "sub": f.sub = true; f.sup = false; break;
      case "a": { const href = attr("href"); if (href && /^(https?:|mailto:)/i.test(href)) f.href = href; break; }
      case "div": case "p": case "span":
        if (/\bcsl-left-margin\b/.test(cls)) { role = "label"; target = label; }
        else if (/\bcsl-block\b/.test(cls)) { role = "block"; if (body.length && !body[body.length - 1].br) body.push({ text: "\n", br: true }); }
        else if (/\bcsl-right-inline\b|\bcsl-indent\b/.test(cls)) { role = "body"; target = body; }
        break;
    }
    const style = attr("style");
    if (style) f = styleToFmt(style, f);
    stack.push({ tag, fmt: f, role });
  }
  trimRuns(label);
  trimRuns(body);
  return { label: label.length ? label : undefined, body: autoLink ? linkify(body) : body };
}

function clean(f: Fmt): Fmt {
  const o: Fmt = {};
  if (f.italic) o.italic = true;
  if (f.bold) o.bold = true;
  if (f.smallCaps) o.smallCaps = true;
  if (f.underline) o.underline = true;
  if (f.sup) o.sup = true;
  if (f.sub) o.sub = true;
  if (f.href) o.href = f.href;
  return o;
}
function sameFmt(r: Run, f: Fmt): boolean {
  return !!r.italic === !!f.italic && !!r.bold === !!f.bold && !!r.smallCaps === !!f.smallCaps &&
    !!r.underline === !!f.underline && !!r.sup === !!f.sup && !!r.sub === !!f.sub && (r.href ?? "") === (f.href ?? "");
}

function trimRuns(runs: Run[]): void {
  // collapse doubled spaces across run boundaries, trim ends
  for (let i = 1; i < runs.length; i++) {
    if (/ $/.test(runs[i - 1].text) && /^ /.test(runs[i].text) && !runs[i].tab) runs[i].text = runs[i].text.slice(1);
  }
  while (runs.length && (runs[0].br || !runs[0].text.trim())) runs.shift();
  while (runs.length && (runs[runs.length - 1].br || !runs[runs.length - 1].text.trim())) runs.pop();
  if (runs.length) {
    runs[0].text = runs[0].text.replace(/^\s+/, "");
    runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, "");
  }
  for (let i = runs.length - 1; i >= 0; i--) if (!runs[i].text) runs.splice(i, 1);
}

/** Turn bare URLs in unlinked runs into links. Trailing punctuation stays outside the link. */
function linkify(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (r.href || r.tab || r.br) { out.push(r); continue; }
    let last = 0;
    URL_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    let any = false;
    while ((m = URL_RE.exec(r.text))) {
      let url = m[0];
      const trail = url.match(/[.,;:!?)\]}'"’”]+$/);
      if (trail) {
        // keep a closing paren that is balanced inside the URL
        let t = trail[0];
        if (t.startsWith(")") && (url.match(/\(/g)?.length ?? 0) > (url.slice(0, -t.length).match(/\)/g)?.length ?? 0)) t = t.slice(1);
        url = url.slice(0, url.length - t.length);
      }
      if (m.index > last) out.push({ ...r, text: r.text.slice(last, m.index) });
      out.push({ ...r, text: url, href: url });
      last = m.index + url.length;
      URL_RE.lastIndex = last;
      any = true;
    }
    if (!any) out.push(r);
    else if (last < r.text.length) out.push({ ...r, text: r.text.slice(last) });
  }
  return out;
}

/** Runs for an entry as one line: label, tab, body. */
export function paragraphRuns(p: EntryParagraph): Run[] {
  return p.label ? [...p.label, { text: "\t", tab: true }, ...p.body] : p.body;
}

export function runsToText(runs: Run[]): string {
  return runs.map((r) => r.text).join("");
}

export function titleLooksBold(bib: RenderedBibliography): boolean {
  if (bib.titleStyle?.bold !== undefined) return bib.titleStyle.bold;
  return /^references$/i.test(bib.title.trim());
}

export function isNumeric(bib: RenderedBibliography): boolean {
  return !!bib.format.secondFieldAlign;
}

export function entryParagraphs(bib: RenderedBibliography): EntryParagraph[] {
  return bib.entries.map((e) => {
    const p = htmlToParagraph(e.html || escapeHtml(e.text));
    if (!p.body.length && !p.label && e.text) return { body: [{ text: e.text.trim() }] };
    return p;
  });
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
