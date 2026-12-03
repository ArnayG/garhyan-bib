"use client";
import { useT } from "@/lib/i18n";
import type { Transferred } from "@/lib/transfer";

/** Asks before adding a project that arrived through a transfer link. */
export default function IncomingDialog({ incoming, onAdd, onClose }: { incoming: Transferred; onAdd: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <div className="overlay">
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="incoming-title">
        <div className="dialog-head">
          <h2 id="incoming-title">{t("Add “{name}”?", { name: incoming.name })}</h2>
        </div>
        <div className="dialog-body">
          <p>
            {incoming.items.length === 1
              ? t("This link holds a bibliography with 1 source. It will be added as a new project in this browser.")
              : t("This link holds a bibliography with {n} sources. It will be added as a new project in this browser.", { n: incoming.items.length })}
          </p>
        </div>
        <div className="dialog-foot">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{t("No thanks")}</button>
          <button type="button" className="btn primary" onClick={onAdd}>
            {t("Add project")}
          </button>
        </div>
      </div>
    </div>
  );
}
