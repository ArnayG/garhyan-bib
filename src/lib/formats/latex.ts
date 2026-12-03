/**
 * LaTeX ⇄ Unicode for BibTeX values.
 *
 * Decoding turns `{\"O}sterreich \& {DNA}` into `Österreich & DNA`, maps
 * \textit/\emph/\textbf/\textsc/\textsuperscript/\textsubscript to the CSL
 * rich-text tags citeproc understands (<i>, <b>, <sup>, <sub>,
 * <span style="font-variant:small-caps;">) and drops protective braces.
 */

const ACCENTS: Record<string, string> = {
  '"': "̈", "'": "́", "`": "̀", "^": "̂", "~": "̃",
  "=": "̄", ".": "̇", u: "̆", v: "̌", H: "̋",
  c: "̧", k: "̨", r: "̊", d: "̣", b: "̱", t: "͡",
};

const SYMBOLS: Record<string, string> = {
  ss: "ß", o: "ø", O: "Ø", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å",
  l: "ł", L: "Ł", i: "ı", j: "ȷ", dh: "ð", DH: "Ð", th: "þ", TH: "Þ", ng: "ŋ", NG: "Ŋ",
  dj: "đ", DJ: "Đ", SS: "SS",
  textendash: "–", textemdash: "—", textquoteright: "’", textquoteleft: "‘",
  textquotedblleft: "“", textquotedblright: "”", textquotesingle: "'", textquotedbl: '"',
  guillemotleft: "«", guillemotright: "»", guilsinglleft: "‹", guilsinglright: "›",
  quotedblbase: "„", quotesinglbase: "‚",
  ldots: "…", dots: "…", textellipsis: "…", S: "§", P: "¶", textsection: "§", textparagraph: "¶",
  copyright: "©", textcopyright: "©", textregistered: "®", texttrademark: "™",
  pounds: "£", textsterling: "£", euro: "€", texteuro: "€", textyen: "¥", textcent: "¢",
  textdegree: "°", textdagger: "†", textdaggerdbl: "‡", dag: "†", ddag: "‡", textbullet: "•",
  textasciitilde: "~", textasciicircum: "^", textbackslash: "\\", textbar: "|", textless: "<", textgreater: ">",
  textunderscore: "_", textperiodcentered: "·", textonehalf: "½", textonequarter: "¼", textthreequarters: "¾",
  textexclamdown: "¡", textquestiondown: "¿", textordfeminine: "ª", textordmasculine: "º",
  textmu: "µ", textohm: "Ω", textpm: "±", pm: "±", times: "×", texttimes: "×", div: "÷", textdiv: "÷",
  cdot: "·", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", sim: "∼", infty: "∞",
  rightarrow: "→", to: "→", leftarrow: "←", leftrightarrow: "↔", Rightarrow: "⇒", deg: "°", circ: "∘",
  prime: "′", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫", sqrt: "√", propto: "∝",
  in: "∈", cap: "∩", cup: "∪", subset: "⊂", supset: "⊃", forall: "∀", exists: "∃", emptyset: "∅",
  hbar: "ℏ", ell: "ℓ", AA_: "Å", LaTeX: "LaTeX", TeX: "TeX", BibTeX: "BibTeX", textnumero: "№",
  quad: " ", qquad: " ", enspace: " ", thinspace: " ", nobreakspace: " ", space: " ",
  textendashsym: "–", ss_: "ß", checkmark: "✓",
  // Greek
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η",
  theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π",
  varpi: "ϖ", rho: "ρ", varrho: "ϱ", sigma: "σ", varsigma: "ς", tau: "τ", upsilon: "υ", phi: "ϕ",
  varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ",
  Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  textalpha: "α", textbeta: "β", textgamma: "γ", textmugreek: "μ",
};

/** Commands whose single argument is kept as plain content. */
const PASSTHROUGH = new Set([
  "textrm", "textsf", "texttt", "textup", "textmd", "textnormal", "mathrm", "mathsf", "mathtt",
  "text", "mbox", "hbox", "ensuremath", "MakeUppercase", "MakeLowercase", "uppercase", "lowercase",
  "mathbf", "mathit", "mathcal", "mathbb", "boldsymbol", "bm", "NoCaseChange", "noopsort", "url", "nolinkurl",
  "path", "detokenize", "unskip", "foreignlanguage", "hyphenation", "textlatin", "textgreek",
]);
/** Commands that take an argument and are dropped together with it. */
const DROP_WITH_ARG = new Set(["noopsort", "SortNoop", "sortnoop", "label", "cite", "citep", "citet", "index"]);
const FORMAT: Record<string, [string, string]> = {
  textit: ["<i>", "</i>"], emph: ["<i>", "</i>"], textsl: ["<i>", "</i>"], mkbibitalic: ["<i>", "</i>"],
  mkbibemph: ["<i>", "</i>"], mathit_: ["<i>", "</i>"],
  textbf: ["<b>", "</b>"], mkbibbold: ["<b>", "</b>"],
  textsc: ['<span style="font-variant:small-caps;">', "</span>"],
  textsuperscript: ["<sup>", "</sup>"], mkbibsuperscript: ["<sup>", "</sup>"],
  textsubscript: ["<sub>", "</sub>"], mkbibsubscript: ["<sub>", "</sub>"],
  enquote: ["“", "”"], mkbibquote: ["“", "”"], textquote: ["“", "”"],
};
/** Declarations like {\it text} / {\em text} that format the rest of the group. */
const DECL: Record<string, [string, string]> = {
  it: ["<i>", "</i>"], em: ["<i>", "</i>"], itshape: ["<i>", "</i>"], sl: ["<i>", "</i>"], slshape: ["<i>", "</i>"],
  bf: ["<b>", "</b>"], bfseries: ["<b>", "</b>"],
  sc: ['<span style="font-variant:small-caps;">', "</span>"], scshape: ['<span style="font-variant:small-caps;">', "</span>"],
  rm: ["", ""], tt: ["", ""], sf: ["", ""], normalfont: ["", ""], upshape: ["", ""], mdseries: ["", ""],
  small: ["", ""], footnotesize: ["", ""], large: ["", ""], Large: ["", ""], tiny: ["", ""], normalsize: ["", ""],
  relax: ["", ""], protect: ["", ""], selectlanguage: ["", ""],
};

export type LatexDecodeOptions = { markup?: boolean };

/** Decode a LaTeX string to Unicode. With `markup` (default true) formatting commands become CSL rich-text HTML. */
export function latexToUnicode(input: string, opts: LatexDecodeOptions = {}): string {
  const markup = opts.markup !== false;
  let pos = 0;
  const s = input;

  function readGroup(): string {
    // assumes s[pos] === "{"
    pos++;
    const out = readUntil("}");
    if (s[pos] === "}") pos++;
    return out;
  }

  /** Read one argument: a {group} or a single (non-space) character/command. */
  function readArg(raw = false): string {
    while (s[pos] === " " || s[pos] === "\n" || s[pos] === "\t") pos++;
    if (s[pos] === "{") {
      if (raw) {
        const start = ++pos;
        let depth = 1;
        while (pos < s.length && depth > 0) {
          if (s[pos] === "\\") { pos += 2; continue; }
          if (s[pos] === "{") depth++;
          else if (s[pos] === "}") depth--;
          pos++;
        }
        return s.slice(start, pos - 1);
      }
      return readGroup();
    }
    if (s[pos] === "\\") return readCommand();
    const ch = s[pos] ?? "";
    pos++;
    return ch;
  }

  function readCommand(): string {
    // s[pos] === "\\"
    pos++;
    let name = "";
    if (/[A-Za-z]/.test(s[pos] ?? "")) {
      while (pos < s.length && /[A-Za-z]/.test(s[pos])) name += s[pos++];
      // a control word swallows following spaces
      if (s[pos] === "*") pos++;
      while (s[pos] === " ") pos++;
    } else {
      name = s[pos] ?? "";
      pos++;
    }
    if (name in ACCENTS) {
      // \"o, \"{o}, \v{c}, \c c
      const arg = readArg();
      const base = arg === "ı" ? "i" : arg === "ȷ" ? "j" : arg;
      if (!base) return /[A-Za-z]/.test(name) ? "" : name;
      return (base[0] + ACCENTS[name] + base.slice(1)).normalize("NFC");
    }
    switch (name) {
      case "&": case "%": case "$": case "#": case "_": case "{": case "}": case "@":
        return name;
      case "\\": return " ";
      case " ": return " ";
      case ",": case ";": case ":": case "!": case ">": return name === "!" ? "" : " ";
      case "-": case "/": return "";
      case "~": return "~";
      case "^": return "^";
    }
    if (DROP_WITH_ARG.has(name)) { readArg(true); return ""; }
    if (name === "href") { const url = readArg(true); const text = readArg(); return text || url; }
    if (name === "url" || name === "nolinkurl" || name === "path") return readArg(true);
    if (name === "foreignlanguage" || name === "hyphenation") { readArg(true); return readArg(); }
    if (name === "frac") { const a = readArg(); const b = readArg(); return `${a}/${b}`; }
    if (name in FORMAT) {
      const [open, close] = FORMAT[name];
      const content = readArg();
      return markup || open === "“" ? open + content + close : content;
    }
    if (PASSTHROUGH.has(name)) return readArg();
    if (name in SYMBOLS) return SYMBOLS[name];
    if (name in DECL) return `\u0000DECL:${name}\u0000`;
    // Unknown command: drop the command name, keep any following group content.
    return "";
  }

  function readUntil(end: string | null): string {
    let out = "";
    let pendingClose = "";
    while (pos < s.length) {
      const ch = s[pos];
      if (end && ch === end) break;
      if (ch === "\\") {
        const r = readCommand();
        const m = /^\u0000DECL:(\w+)\u0000$/.exec(r);
        if (m) {
          const [open, close] = DECL[m[1]];
          if (markup && open) { out += open; pendingClose = close + pendingClose; }
        } else out += r;
        continue;
      }
      if (ch === "{") { out += readGroup(); continue; }
      if (ch === "}") { pos++; continue; } // stray
      if (ch === "$") { pos++; continue; }
      if (ch === "~") { out += " "; pos++; continue; }
      if (ch === "-" && s.startsWith("---", pos)) { out += "—"; pos += 3; continue; }
      if (ch === "-" && s.startsWith("--", pos)) { out += "–"; pos += 2; continue; }
      if (ch === "`" && s[pos + 1] === "`") { out += "“"; pos += 2; continue; }
      if (ch === "'" && s[pos + 1] === "'") { out += "”"; pos += 2; continue; }
      if (ch === "`") { out += "‘"; pos++; continue; }
      if (ch === "!" && s[pos + 1] === "`") { out += "¡"; pos += 2; continue; }
      if (ch === "?" && s[pos + 1] === "`") { out += "¿"; pos += 2; continue; }
      if (ch === "^" || ch === "_") {
        // math super/subscript
        pos++;
        const arg = readArg();
        out += markup ? (ch === "^" ? `<sup>${arg}</sup>` : `<sub>${arg}</sub>`) : arg;
        continue;
      }
      out += ch;
      pos++;
    }
    return out + pendingClose;
  }

  const result = readUntil(null);
  return result.replace(/[ \t\r\n]+/g, " ").replace(/<(i|b|sup|sub)><\/\1>/g, "").trim();
}

// ---------------------------------------------------------------------------
// Encoding

const REVERSE_ACCENTS: Record<string, string> = Object.fromEntries(
  Object.entries(ACCENTS).map(([k, v]) => [v, k]),
);
const REVERSE_SYMBOLS: Record<string, string> = {
  "ß": "\\ss", "ø": "\\o", "Ø": "\\O", "æ": "\\ae", "Æ": "\\AE", "œ": "\\oe", "Œ": "\\OE",
  "å": "\\aa", "Å": "\\AA", "ł": "\\l", "Ł": "\\L", "ı": "\\i", "ð": "\\dh", "Ð": "\\DH",
  "þ": "\\th", "Þ": "\\TH", "đ": "\\dj", "Đ": "\\DJ",
  "–": "--", "—": "---", "“": "``", "”": "''", "‘": "`", "’": "'", "…": "\\ldots",
  "§": "\\S", "¶": "\\P", "©": "\\textcopyright", "®": "\\textregistered", "™": "\\texttrademark",
  "£": "\\pounds", "€": "\\texteuro", "°": "\\textdegree", "†": "\\textdagger", "‡": "\\textdaggerdbl",
  "•": "\\textbullet", "¡": "!`", "¿": "?`", "«": "\\guillemotleft", "»": "\\guillemotright",
  " ": "~", "±": "$\\pm$", "×": "$\\times$", "≤": "$\\leq$", "≥": "$\\geq$", "≈": "$\\approx$",
  "∞": "$\\infty$", "→": "$\\rightarrow$", "·": "\\textperiodcentered",
  "α": "$\\alpha$", "β": "$\\beta$", "γ": "$\\gamma$", "δ": "$\\delta$", "ε": "$\\epsilon$",
  "ζ": "$\\zeta$", "η": "$\\eta$", "θ": "$\\theta$", "κ": "$\\kappa$", "λ": "$\\lambda$", "μ": "$\\mu$",
  "ν": "$\\nu$", "ξ": "$\\xi$", "π": "$\\pi$", "ρ": "$\\rho$", "σ": "$\\sigma$", "τ": "$\\tau$",
  "υ": "$\\upsilon$", "φ": "$\\varphi$", "ϕ": "$\\phi$", "χ": "$\\chi$", "ψ": "$\\psi$", "ω": "$\\omega$",
  "Γ": "$\\Gamma$", "Δ": "$\\Delta$", "Θ": "$\\Theta$", "Λ": "$\\Lambda$", "Ξ": "$\\Xi$", "Π": "$\\Pi$",
  "Σ": "$\\Sigma$", "Φ": "$\\Phi$", "Ψ": "$\\Psi$", "Ω": "$\\Omega$",
};

export type LatexEncodeOptions = {
  /** Keep non-ASCII as UTF-8 (BibLaTeX/biber) instead of LaTeX commands. */
  unicode?: boolean;
};

/** Escape a plain-text string for a BibTeX value (no rich-text handling). */
export function unicodeToLatex(text: string, opts: LatexEncodeOptions = {}): string {
  let out = "";
  const chars = Array.from(text.normalize("NFC"));
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    switch (ch) {
      case "\\": out += "\\textbackslash{}"; continue;
      case "{": out += "\\{"; continue;
      case "}": out += "\\}"; continue;
      case "&": case "%": case "$": case "#": case "_": out += "\\" + ch; continue;
      case "~": out += "\\textasciitilde{}"; continue;
      case "^": out += "\\textasciicircum{}"; continue;
    }
    if (ch.charCodeAt(0) < 128) { out += ch; continue; }
    if (opts.unicode) {
      // Even with UTF-8 keep typographic dashes readable as-is.
      out += ch === " " ? "~" : ch;
      continue;
    }
    const sym = REVERSE_SYMBOLS[ch];
    if (sym) { out += /^\\[A-Za-z]+$/.test(sym) ? `{${sym}}` : sym; continue; }
    const decomposed = ch.normalize("NFD");
    if (decomposed.length >= 2) {
      let base = decomposed[0];
      const marks = Array.from(decomposed.slice(1));
      if (base.charCodeAt(0) < 128 && marks.every((m) => REVERSE_ACCENTS[m])) {
        if (base === "i" && marks.some((m) => "̈́̀̂̃̄̆".includes(m))) base = "\\i";
        let enc = base;
        for (const m of marks) {
          const cmd = REVERSE_ACCENTS[m];
          enc = /[A-Za-z]/.test(cmd) ? `\\${cmd}{${enc}}` : `\\${cmd}${enc.length === 1 ? enc : `{${enc}}`}`;
        }
        out += `{${enc}}`;
        continue;
      }
    }
    out += ch;
  }
  return out;
}
