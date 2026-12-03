"use client";
/**
 * Reads a book's ISBN barcode with the camera. Uses the browser's own
 * BarcodeDetector when it has one (Chrome on Android) and otherwise loads
 * ZXing, only once the dialog opens. Video never leaves the device.
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** Book barcodes are EAN-13 starting 978 or 979 (the ISBN-13 itself). */
export function isbnFromBarcode(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  if (!/^97[89]\d{10}$/.test(d)) return null;
  const sum = d.slice(0, 12).split("").reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(d[12]) ? d : null;
}

export function canScan(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export default function ScanDialog({ onIsbn, onClose }: { onIsbn: (isbn: string) => void; onClose: () => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState<"start" | "point" | "blocked" | "failed">("start");
  const [error, setError] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    let stopZxing: (() => void) | null = null;
    const found = (raw: string) => {
      const isbn = isbnFromBarcode(raw);
      if (!isbn || stopped) return false;
      stopped = true;
      onIsbn(isbn);
      return true;
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) return;
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setMsg("point");
        const Native = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        if (Native) {
          const det = new Native({ formats: ["ean_13"] });
          const tick = async () => {
            if (stopped) return;
            try {
              const codes = await det.detect(v);
              if (codes.some((c) => found(c.rawValue))) return;
            } catch {}
            timer = window.setTimeout(tick, 200);
          };
          void tick();
        } else {
          const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
          if (stopped) return;
          const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]]);
          const reader = new BrowserMultiFormatReader(hints);
          const controls = await reader.decodeFromVideoElement(v, (result) => {
            if (result) found(result.getText());
          });
          stopZxing = () => controls.stop();
          if (stopped) stopZxing();
        }
      } catch (e) {
        setError(true);
        const name = (e as { name?: string })?.name;
        setMsg(name === "NotAllowedError" ? "blocked" : "failed");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stopZxing?.();
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [onIsbn]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const text = {
    start: t("Starting the camera…"),
    point: t("Point the camera at the barcode on the back of the book."),
    blocked: t("Camera access was blocked. Allow it in your browser settings, or type the ISBN instead."),
    failed: t("Couldn't start the camera. Type the ISBN instead."),
  }[msg];

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="scan-title">
        <div className="dialog-head">
          <h2 id="scan-title">{t("Scan a book")}</h2>
          <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
        </div>
        <div className="dialog-body">
          <div className="scan-view">
            <video ref={video} muted playsInline aria-label={t("Camera preview")} />
            {!error && <span className="scan-line" aria-hidden />}
          </div>
          <p className={`scan-msg${error ? " error" : ""}`} role="status">{text}</p>
        </div>
      </div>
    </div>
  );
}
