"use client";
/** The overlay, frame and header shared by the narrow dialogs. */
import { useEffect, type FormEvent, type ReactNode } from "react";
import { useT } from "@/lib/i18n";

/** Calls onClose when Escape is pressed, wherever focus is. */
export function useEscape(onClose: () => void) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
}

type Props = {
  /** The heading's id, also used for aria-labelledby. */
  titleId: string;
  title: ReactNode;
  onClose: () => void;
  /** Makes the whole dialog a form. */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
};

export default function Dialog({ titleId, title, onClose, onSubmit, children }: Props) {
  const t = useT();
  const inner = (
    <>
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
      </div>
      {children}
    </>
  );
  const frame = { className: "dialog narrow", role: "dialog", "aria-modal": true, "aria-labelledby": titleId } as const;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {onSubmit ? <form {...frame} onSubmit={onSubmit}>{inner}</form> : <div {...frame}>{inner}</div>}
    </div>
  );
}
