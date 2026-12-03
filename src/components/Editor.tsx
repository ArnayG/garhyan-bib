"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CiteEngine } from "@/lib/cite/engine";
import { COMMON_KEYS, PREFORMATTED_KEY, ROLE_LABELS, TYPES, typeDef, typeDefFor, type FieldDef, type TypeDef } from "@/lib/fields";
import { dateToInput, inputToDate } from "@/lib/text/dates";
import { itemWarnings } from "@/lib/text/clean";
import { useT } from "@/lib/i18n";
import type { CslDate, CslItem, CslName } from "@/lib/types";

type NameRow = { key: number; role: string; org: boolean; given: string; family: string; literal: string; extra: CslName };

const NAME_KEYS = Object.keys(ROLE_LABELS);
let rowKey = 0;

function toRows(item: CslItem): NameRow[] {
  const rows: NameRow[] = [];
  for (const role of NAME_KEYS) {
    const list = item[role] as CslName[] | undefined;
    if (!Array.isArray(list)) continue;
    for (const n of list) {
      const family = [n["non-dropping-particle"], n.family].filter(Boolean).join(" ");
      const given = [n.given, n["dropping-particle"]].filter(Boolean).join(" ");
      rows.push({
        key: rowKey++,
        role,
        org: !!n.literal && !n.family,
        given,
        family: family + (n.suffix ? `, ${n.suffix}` : ""),
        literal: n.literal ?? "",
        extra: n,
      });
    }
  }
  return rows;
}

const PARTICLES = /^((?:van der|van den|van de|de la|de los|von der|van|von|de|del|della|di|da|du|la|le|ten|ter|dos|das|do)\s+)/i;

function rowToName(r: NameRow): CslName | null {
  if (r.org) return r.literal.trim() ? { literal: r.literal.trim() } : null;
  const given = r.given.trim();
  let family = r.family.trim();
  if (!given && !family) return null;
  const n: CslName = {};
  const suf = family.match(/,\s*(Jr\.?|Sr\.?|II|III|IV|V)$/i);
  if (suf) {
    n.suffix = suf[1];
    family = family.slice(0, suf.index).trim();
  }
  const part = family.match(PARTICLES);
  if (part && family.length > part[0].length) {
    n["non-dropping-particle"] = part[1].trim();
    family = family.slice(part[0].length);
  }
  if (family) n.family = family;
  if (given) n.given = given;
  if (!family && given) return { literal: given };
  return n;
}

function applyRows(item: CslItem, rows: NameRow[]): CslItem {
  const out: CslItem = { ...item };
  for (const role of NAME_KEYS) delete out[role];
  for (const r of rows) {
    const n = rowToName(r);
    if (!n) continue;
    const list = (out[r.role] as CslName[] | undefined) ?? [];
    list.push(n);
    out[r.role] = list;
  }
  return out;
}

const SKIP = new Set(["id", "type", "_preformatted", "_intext", ...NAME_KEYS, "citation-key"]);

const EXTRA_FIELDS: FieldDef[] = [
  { key: "title-short", label: "Short title" },
  { key: "container-title-short", label: "Abbreviated journal or site name" },
  { key: "original-title", label: "Original title" },
  { key: "language", label: "Language", hint: "e.g. en, fr" },
  { key: "abstract", label: "Abstract", kind: "long" },
  { key: "annote", label: "Annotation", kind: "long", hint: "Used by annotated bibliography styles" },
  { key: "note", label: "Note" },
];

function isDateKey(key: string) {
  return ["issued", "accessed", "original-date", "event-date", "submitted"].includes(key);
}

function today(): CslDate {
  const d = new Date();
  return { "date-parts": [[d.getFullYear(), d.getMonth() + 1, d.getDate()]] };
}

/** A usable http(s) link from what's typed in the URL field, or null. */
function urlHref(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
}

function doiHref(raw: string): string | null {
  const m = raw.trim().match(/10\.\d{4,9}\/\S+/);
  return m ? `https://doi.org/${m[0]}` : null;
}

function OpenLink({ href, label }: { href: string | null; label: string }) {
  const t = useT();
  const icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 4h6v6" />
      <path d="M20 4l-9 9" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
  if (!href) {
    return (
      <span className="open-link disabled" aria-hidden="true" title={t("Enter a link to open it")}>
        {icon}
      </span>
    );
  }
  return (
    <a className="open-link" href={href} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}>
      {icon}
    </a>
  );
}

type Props = {
  item: CslItem;
  isNew: boolean;
  styleId: string;
  locale: string;
  onSave: (item: CslItem) => void;
  onCancel: () => void;
  onDelete?: () => void;
  /** Open on this source type (a TYPES key), e.g. from the "Cite a" picker. */
  initialKey?: string;
};

export default function Editor({ item, isNew, styleId, locale, onSave, onCancel, onDelete, initialKey }: Props) {
  const [draft, setDraft] = useState<CslItem>(() => {
    if (initialKey === PREFORMATTED_KEY) return { ...item, type: "document", _preformatted: item._preformatted ?? "" };
    const ty = initialKey ? TYPES.find((x) => x.key === initialKey) : undefined;
    return ty ? { ...item, type: ty.type, ...(ty.preset ?? {}) } : item;
  });
  const t = useT();
  // Types like "Government publication" share a CSL type with others and have no preset to tell them apart,
  // so remember which one was picked.
  const [chosenKey, setChosenKey] = useState<string | null>(initialKey && initialKey !== PREFORMATTED_KEY ? initialKey : null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });
  // Take focus on open, and close on Escape wherever focus is.
  useEffect(() => {
    const d = dialogRef.current;
    const first = d?.querySelector<HTMLElement>("[data-autofocus]") ?? null;
    (first ?? d)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) cancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const startType = isNew && initialKey ? TYPES.find((x) => x.key === initialKey) : undefined;
  const [rows, setRows] = useState<NameRow[]>(() => {
    const r = toRows(item);
    return r.length || !startType ? r : [{ key: rowKey++, role: startType.roles[0], org: false, given: "", family: "", literal: "", extra: {} }];
  });
  const [dates, setDates] = useState<Record<string, string>>(() => {
    const d: Record<string, string> = {};
    for (const k of ["issued", "accessed", "original-date", "event-date", "submitted"]) d[k] = dateToInput(item[k] as CslDate | undefined);
    if (startType && !d.accessed && startType.fields.some((x) => x.key === "accessed")) d.accessed = dateToInput(today());
    return d;
  });
  const preformatted = typeof draft._preformatted === "string";
  const chosen = chosenKey ? TYPES.find((x) => x.key === chosenKey) : undefined;
  const chosenStillFits = !!chosen && chosen.type === draft.type && (!chosen.preset || Object.entries(chosen.preset).every(([k, v]) => draft[k] === v));
  const def: TypeDef = preformatted ? typeDef("document") : chosen && chosenStillFits ? chosen : typeDefFor(draft);

  const full = useMemo(() => {
    let out = applyRows(draft, rows);
    for (const [k, v] of Object.entries(dates)) {
      const parsed = v.trim() ? inputToDate(v) : undefined;
      if (parsed) out[k] = parsed;
      else delete out[k];
    }
    // Drop empty strings so styles don't print empty punctuation.
    out = Object.fromEntries(Object.entries(out).filter(([, v]) => v !== "" && v !== undefined)) as CslItem;
    return out;
  }, [draft, rows, dates]);

  // Live preview with its own engine so the main bibliography isn't touched.
  const [preview, setPreview] = useState<{ bib: string; intext: string } | null>(null);
  const engineRef = useRef<CiteEngine | null>(null);
  const [engineReady, setEngineReady] = useState(0);
  useEffect(() => {
    let alive = true;
    import("@/lib/cite/engine")
      .then(({ CiteEngine }) => CiteEngine.create(styleId, locale || undefined))
      .then((e) => {
        if (!alive) return;
        engineRef.current = e;
        setEngineReady((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [styleId, locale]);
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    try {
      e.setItems([full]);
      const b = e.bibliography();
      const c = e.citation([{ id: full.id }], e.info.class === "note" ? "note" : "parenthetical");
      setPreview({ bib: b.entries[0]?.html ?? "", intext: c.html });
    } catch {
      setPreview(null);
    }
  }, [full, engineReady]);

  const warnings = preformatted ? [] : itemWarnings(full);
  const warnedFields = new Set(warnings.map((w) => w.field));

  const set = (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  function changeType(key: string) {
    if (key === PREFORMATTED_KEY) {
      setDraft((d) => ({ ...d, type: "document", _preformatted: d._preformatted ?? "" }));
      return;
    }
    const ty = TYPES.find((x) => x.key === key);
    if (!ty) return;
    setChosenKey(key);
    setDraft((d) => {
      const next: CslItem = { ...d, type: ty.type };
      delete next._preformatted;
      delete next._intext;
      // Clear values left by a previous preset.
      const old = typeDefFor(d);
      if (old.preset) for (const k of Object.keys(old.preset)) if (next[k] === old.preset[k]) delete next[k];
      if (ty.preset) Object.assign(next, ty.preset);
      return next;
    });
    if (["webpage", "post-weblog", "post", "article-newspaper", "article-magazine", "motion_picture"].includes(ty.type) && !dates.accessed) {
      setDates((d) => ({ ...d, accessed: dateToInput(today()) }));
    }
    if (!rows.length) setRows([{ key: rowKey++, role: ty.roles[0], org: false, given: "", family: "", literal: "", extra: {} }]);
  }

  const shown = new Set(def.fields.map((x) => x.key));
  const leftovers = Object.keys(draft).filter((k) => !SKIP.has(k) && !shown.has(k) && !isDateKey(k) && !EXTRA_FIELDS.some((x) => x.key === k));

  function field(fd: FieldDef) {
    const id = `f-${fd.key}`;
    const warned = warnedFields.has(fd.key);
    if (fd.kind === "date" || isDateKey(fd.key)) {
      const parsed = dates[fd.key]?.trim() ? inputToDate(dates[fd.key]) : undefined;
      const bad = !!dates[fd.key]?.trim() && (!parsed || (!parsed["date-parts"] && !parsed.literal));
      return (
        <label className={`field${warned ? " warned" : ""}`} key={fd.key} htmlFor={id}>
          <span>{t(fd.label)}</span>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              id={id}
              value={dates[fd.key] ?? ""}
              placeholder={t(fd.hint ?? "YYYY-MM-DD")}
              onChange={(e) => setDates((d) => ({ ...d, [fd.key]: e.target.value }))}
            />
            {fd.key === "accessed" && (
              <button type="button" className="btn small" onClick={() => setDates((d) => ({ ...d, accessed: dateToInput(today()) }))}>
                {t("Today")}
              </button>
            )}
          </div>
          {bad && <div className="hint">{t("Couldn't read that date. Try 2024-03-15, March 2024, or 2024.")}</div>}
        </label>
      );
    }
    const value = draft[fd.key];
    const str = value === undefined || value === null ? "" : String(value);
    return (
      <label className={`field${warned ? " warned" : ""}`} key={fd.key} htmlFor={id}>
        <span>{t(fd.label)}</span>
        {fd.kind === "long" ? (
          <textarea id={id} value={str} onChange={(e) => set(fd.key, e.target.value)} style={{ fontFamily: "inherit", fontSize: 16, minHeight: 80 }} />
        ) : fd.key === "URL" || fd.key === "DOI" ? (
          <div className="with-action">
            <input id={id} value={str} placeholder={fd.hint && t(fd.hint)} inputMode="url" spellCheck={false} onChange={(e) => set(fd.key, e.target.value)} />
            <OpenLink href={fd.key === "DOI" ? doiHref(str) : urlHref(str)} label={fd.key === "DOI" ? t("Open the DOI in a new tab") : t("Open the link in a new tab")} />
          </div>
        ) : (
          <input id={id} value={str} placeholder={fd.hint && t(fd.hint)} onChange={(e) => set(fd.key, e.target.value)} />
        )}
      </label>
    );
  }

  const roleOptions = Array.from(new Set([...def.roles, ...rows.map((r) => r.role)]));

  function moveRow(i: number, dir: -1 | 1) {
    setRows((rs) => {
      const j = i + dir;
      if (j < 0 || j >= rs.length) return rs;
      const copy = rs.slice();
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  }

  function save() {
    onSave(full);
  }

  const currentKey = preformatted ? PREFORMATTED_KEY : def.key;
  const common = TYPES.filter((x) => COMMON_KEYS.includes(x.key));
  const rest = TYPES.filter((x) => !COMMON_KEYS.includes(x.key)).sort((a, b) => t(a.label).localeCompare(t(b.label)));

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="editor-title" tabIndex={-1} ref={dialogRef} style={{ outline: "none" }}>
        <div className="dialog-head">
          <h2 id="editor-title">{isNew ? t("New source") : t("Edit source")}</h2>
          <button type="button" className="close" aria-label={t("Close")} onClick={onCancel}>×</button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="dialog-body">
            {preview && (preview.bib || preview.intext) && !preformatted && (
              <div className="preview" aria-live="polite">
                <span className="k">{t("Preview")}</span>
                <div className="hanging" dangerouslySetInnerHTML={{ __html: preview.bib }} />
                {preview.intext && (
                  <div style={{ marginTop: 6, color: "var(--faint)", fontSize: 15 }}>
                    {t("In-text:")} <span style={{ color: "var(--ink)" }} dangerouslySetInnerHTML={{ __html: preview.intext }} />
                  </div>
                )}
              </div>
            )}

            <label className="field" htmlFor="f-type">
              <span>{t("Source type")}</span>
              <select id="f-type" value={currentKey} onChange={(e) => changeType(e.target.value)}>
                <optgroup label={t("Common")}>
                  {common.map((x) => (
                    <option key={x.key} value={x.key}>{t(x.label)}</option>
                  ))}
                </optgroup>
                <optgroup label={t("More")}>
                  {rest.map((x) => (
                    <option key={x.key} value={x.key}>{t(x.label)}</option>
                  ))}
                  <option value={PREFORMATTED_KEY}>{t("Pre-formatted citation")}</option>
                </optgroup>
              </select>
            </label>

            {preformatted ? (
              <>
                <label className="field" htmlFor="f-pre">
                  <span>{t("Citation, exactly as it should appear")}</span>
                  <textarea
                    id="f-pre"
                    value={String(draft._preformatted ?? "")}
                    onChange={(e) => set("_preformatted", e.target.value)}
                    style={{ fontFamily: "inherit", fontSize: 16 }}
                  />
                  <div className="hint">{t("Wrap italic text in <i>…</i>. It's placed in alphabetical order with the rest.")}</div>
                </label>
                <label className="field" htmlFor="f-intext">
                  <span>{t("In-text citation (optional)")}</span>
                  <input id="f-intext" value={String(draft._intext ?? "")} placeholder={t("e.g. (Smith, 2020)")} onChange={(e) => set("_intext", e.target.value)} />
                </label>
              </>
            ) : (
              <>
                <div className="names">
                  <span className="names-label">{t("Contributors")}</span>
                  {rows.map((r, i) => (
                    <div className="name-row" key={r.key}>
                      <select
                        aria-label={t("Role")}
                        value={r.role}
                        onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, role: e.target.value } : x)))}
                      >
                        {Array.from(new Set([...roleOptions, ...NAME_KEYS])).map((role) => (
                          <option key={role} value={role}>{ROLE_LABELS[role] ? t(ROLE_LABELS[role]) : role}</option>
                        ))}
                      </select>
                      {r.org ? (
                        <input
                          className="grow"
                          aria-label={t("Organization name")}
                          placeholder={t("Organization or single name")}
                          value={r.literal}
                          onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, literal: e.target.value } : x)))}
                        />
                      ) : (
                        <>
                          <input
                            className="grow"
                            aria-label={t("First and middle names")}
                            placeholder={t("First")}
                            value={r.given}
                            onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, given: e.target.value } : x)))}
                          />
                          <input
                            className="grow"
                            aria-label={t("Last name")}
                            placeholder={t("Last")}
                            value={r.family}
                            onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, family: e.target.value } : x)))}
                          />
                        </>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        title={r.org ? t("Switch to a person") : t("Switch to an organization")}
                        aria-label={r.org ? t("Switch to a person") : t("Switch to an organization")}
                        onClick={() =>
                          setRows((rs) =>
                            rs.map((x) =>
                              x.key === r.key
                                ? x.org
                                  ? { ...x, org: false, given: "", family: x.literal }
                                  : { ...x, org: true, literal: [x.given, x.family].filter(Boolean).join(" ") }
                                : x,
                            ),
                          )
                        }
                      >
                        {r.org ? "Aa" : t("Org")}
                      </button>
                      <button type="button" className="icon-btn" aria-label={t("Move up")} title={t("Move up")} disabled={i === 0} onClick={() => moveRow(i, -1)}>↑</button>
                      <button type="button" className="icon-btn" aria-label={t("Remove contributor")} title={t("Remove")} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>×</button>
                    </div>
                  ))}
                  <div className="names-actions">
                    <button type="button" className="link-btn" onClick={() => setRows((rs) => [...rs, { key: rowKey++, role: def.roles[0], org: false, given: "", family: "", literal: "", extra: {} }])}>
                      {t("Add person")}
                    </button>
                    <button type="button" className="link-btn" onClick={() => setRows((rs) => [...rs, { key: rowKey++, role: def.roles[0], org: true, given: "", family: "", literal: "", extra: {} }])}>
                      {t("Add organization")}
                    </button>
                  </div>
                </div>

                {def.fields.map(field)}

                <details className="more">
                  <summary>{t("More fields")}</summary>
                  {EXTRA_FIELDS.map(field)}
                  {leftovers.map((k) => field({ key: k, label: k.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase()) }))}
                </details>

                {warnings.length > 0 && (
                  <div className="warnings">
                    {warnings.map((w) => (
                      <div key={w.field + w.message}>{t(w.message)}</div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="dialog-foot">
            {onDelete && (
              <button type="button" className="link-btn" onClick={onDelete}>{t("Delete")}</button>
            )}
            <span className="spacer" />
            <button type="button" className="btn" onClick={onCancel}>{t("Cancel")}</button>
            <button type="submit" className="btn primary">{isNew ? t("Add to bibliography") : t("Save")}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
