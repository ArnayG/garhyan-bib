"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { PREFORMATTED_KEY, TYPES, TYPE_ALIASES, TYPE_GROUPS, type TypeDef } from "@/lib/fields";
import { translate, useLang, useT } from "@/lib/i18n";

export type CiteMode = "auto" | "website" | "book" | "journal" | "preformatted";

export const MODES: { mode: CiteMode; label: string; placeholder: string; short: string; tiny: string; manualKey: string; prefer?: string[] }[] = [
  { mode: "auto", label: "Anything", placeholder: "Paste a link, DOI or ISBN, or search by title", short: "Link, DOI, ISBN or title", tiny: "Link, DOI or title", manualKey: "webpage" },
  { mode: "website", label: "Website", placeholder: "Paste a web page link (links to PDFs work too)", short: "Paste a web page link", tiny: "Web page link", manualKey: "webpage", prefer: ["webpage", "post-weblog", "article-newspaper", "article-magazine"] },
  { mode: "book", label: "Book", placeholder: "ISBN, or a book's title and author", short: "ISBN or book title", tiny: "ISBN or title", manualKey: "book", prefer: ["book", "chapter"] },
  { mode: "journal", label: "Journal", placeholder: "DOI, PubMed ID, or an article's title", short: "DOI, PubMed ID or title", tiny: "DOI or title", manualKey: "article-journal", prefer: ["article-journal", "paper-conference", "article", "chapter"] },
  { mode: "preformatted", label: "Pre-formatted", placeholder: "Paste a finished citation exactly as it should appear (one per line)", short: "Paste a finished citation", tiny: "Your citation", manualKey: PREFORMATTED_KEY },
];

const ICON: Record<CiteMode, React.ReactNode> = {
  auto: <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />,
  website: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.5 3.6 5.3 3.6 8.5s-1.2 6-3.6 8.5c-2.4-2.5-3.6-5.3-3.6-8.5s1.2-6 3.6-8.5z" />
    </>
  ),
  book: <path d="M4.5 5.5c2.6-.9 5.1-.6 7.5 1v12.5c-2.4-1.6-4.9-1.9-7.5-1zM19.5 5.5c-2.6-.9-5.1-.6-7.5 1v12.5c2.4-1.6 4.9-1.9 7.5-1z" />,
  journal: <path d="M7 3.5h7.5l4 4v13H7zM14.5 3.5v4h4M9.5 12h6.5M9.5 15h6.5M9.5 18h4" />,
  preformatted: <path d="M9 4.5h6v2.5H9zM9 5.5H6.5v15h11v-15H15M9 11h6M9 14h6M9 17h4" />,
};

function Icon({ mode }: { mode: CiteMode }) {
  return (
    <svg className="tab-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON[mode]}
    </svg>
  );
}

const RECENT_KEY = "bib:recent-types";
function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}
export function rememberType(key: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...readRecent().filter((k) => k !== key)].slice(0, 6)));
  } catch {
    /* private mode */
  }
}

type Entry = { key: string; label: string };
const PRE: Entry = { key: PREFORMATTED_KEY, label: "Pre-formatted citation" };
const BY_KEY = new Map<string, Entry>([...TYPES.map((t: TypeDef) => [t.key, { key: t.key, label: t.label }] as const), [PRE.key, PRE]]);

const GROUPS: { label: string; items: Entry[] }[] = (() => {
  const seen = new Set<string>();
  const groups = TYPE_GROUPS.map((g) => ({
    label: g.label,
    items: g.keys.map((k) => BY_KEY.get(k)).filter((e): e is Entry => !!e && !seen.has(e.key) && !!seen.add(e.key)),
  }));
  const other = TYPES.filter((t) => !seen.has(t.key)).map((t) => BY_KEY.get(t.key)!);
  const last = groups[groups.length - 1];
  last.items.push(...other, PRE);
  return groups;
})();

/** Lowercase and strip accents so "articulo" finds "Artículo". */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Matches the English label and aliases, and the translated label when one is shown. */
function matches(e: Entry, q: string, shown: string): number {
  const labels = [...new Set([fold(shown), fold(e.label)])];
  const words = `${labels.join(" ")} ${e.key.replace(/[-_]/g, " ")} ${TYPE_ALIASES[e.key] ?? ""}`.toLowerCase();
  const parts = fold(q).split(/\s+/).filter(Boolean);
  if (!parts.every((p) => words.includes(p))) return 0;
  if (labels.some((l) => l.startsWith(parts[0]))) return 3;
  if (labels.some((l) => l.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(parts[0])))) return 2;
  return 1;
}

type Props = { mode: CiteMode; onMode: (m: CiteMode) => void; onPickType: (key: string) => void };

export default function CiteTabs({ mode, onMode, onPickType }: Props) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const flat = useMemo(() => {
    if (!q.trim()) return null;
    const all = [...BY_KEY.values()];
    return all
      .map((e) => ({ e, s: matches(e, q.trim(), translate(lang, e.label)) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || translate(lang, a.e.label).localeCompare(translate(lang, b.e.label)))
      .map((x) => x.e);
  }, [q, lang]);

  const recentEntries = recent.map((k) => BY_KEY.get(k)).filter((e): e is Entry => !!e);
  const order: Entry[] = flat ?? [...recentEntries, ...GROUPS.flatMap((g) => g.items)];

  function pick(key: string) {
    rememberType(key);
    setOpen(false);
    setQ("");
    onPickType(key);
  }

  const [maxH, setMaxH] = useState<number | undefined>(undefined);
  function toggle() {
    if (!open) {
      const top = wrap.current?.getBoundingClientRect().bottom ?? 0;
      // Fit below the tabs; on short windows, scroll the page so there's room.
      const room = window.innerHeight - top - 16;
      if (window.innerWidth > 560 && room < 360) {
        window.scrollBy({ top: 360 - room, behavior: "smooth" });
        setMaxH(Math.min(600, 360));
      } else setMaxH(window.innerWidth > 560 ? Math.min(600, room) : undefined);
      setRecent(readRecent());
      setQ("");
      setActive(0);
      setTimeout(() => search.current?.focus(), 0);
    }
    setOpen(!open);
  }

  let idx = -1;
  const item = (e: Entry, keyPrefix = "") => {
    idx++;
    const i = idx;
    return (
      <button
        key={keyPrefix + e.key}
        type="button"
        role="option"
        aria-selected={i === active}
        className={`type-opt${i === active ? " active" : ""}`}
        onMouseEnter={() => setActive(i)}
        onClick={() => pick(e.key)}
      >
        {t(e.label)}
      </button>
    );
  };

  return (
    <div className="cite-tabs" ref={wrap}>
      <span className="cite-a">{t("Cite a")}</span>
      <div className="tabs" role="tablist" aria-label={t("What are you citing?")}>
        {MODES.map((m) => (
          <button key={m.mode} type="button" role="tab" aria-selected={mode === m.mode} className={`tab${mode === m.mode ? " on" : ""}`} onClick={() => { onMode(m.mode); setOpen(false); }}>
            <Icon mode={m.mode} />
            <span>{t(m.label)}</span>
          </button>
        ))}
      </div>
      <button type="button" className={`tab more${open ? " on" : ""}`} aria-haspopup="listbox" aria-expanded={open} onClick={toggle}>
          <span>{t("More")}</span>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="chev"><path d="M6 9l6 6 6-6" /></svg>
        </button>

      {open && (
        <div className="type-panel" style={maxH ? { maxHeight: maxH } : undefined} onKeyDown={(e) => {
          if (e.key === "Escape") { setOpen(false); return; }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, Math.min(order.length - 1, a + (e.key === "ArrowDown" ? 1 : -1))));
          }
          if (e.key === "Enter" && order[active]) { e.preventDefault(); pick(order[active].key); }
        }}>
          <div className="type-panel-head">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
            <input
              ref={search}
              value={q}
              onChange={(e) => { setQ(e.target.value); setActive(0); }}
              placeholder={t("Search {n} source types: try \"ChatGPT\", \"court case\", \"podcast\"", { n: BY_KEY.size })}
              aria-label={t("Search source types")}
              role="combobox"
              aria-expanded="true"
              aria-controls="type-list"
            />
          </div>
          <div className="type-body" id="type-list" role="listbox">
            {flat ? (
              flat.length ? <div className="type-flat">{flat.map((e) => item(e))}</div> : <p className="type-empty">{t("No match. Use “Other document” or a pre-formatted citation.")}</p>
            ) : (
              <>
                {recentEntries.length > 0 && (
                  <div className="type-recent">
                    <div className="type-group-label">{t("Recent")}</div>
                    <div className="type-chips">{recentEntries.map((e) => item(e, "r-"))}</div>
                  </div>
                )}
                <div className="type-groups">
                  {GROUPS.map((g) => (
                    <div key={g.label} className="type-group">
                      <div className="type-group-label">{t(g.label)}</div>
                      {g.items.map((e) => item(e))}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="type-foot">{t("Picking a type opens the form for it. ↑ ↓ to move, Enter to pick, Esc to close.")}</div>
        </div>
      )}
    </div>
  );
}
