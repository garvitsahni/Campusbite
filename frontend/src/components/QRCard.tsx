import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { cx } from "../lib/cx";
import { Skeleton } from "./Skeleton";

export interface QRCardProps {
  /** Text encoded into the QR (for example a drop collection pass). */
  value: string;
  title?: string;
  subtitle?: string;
  /** Small print under the QR, e.g. "Show this at the pickup desk." */
  caption?: string;
  /** Rendered QR edge length in px (generated at 2× for crisp screens). */
  size?: number;
  className?: string;
}

/**
 * Client-side QR card for drop collection (no server image, no third-party
 * call). The QR tile always stays white with dark modules so it scans in dark
 * mode too.
 */
export function QRCard({
  value,
  title = "Collection pass",
  subtitle,
  caption,
  size = 200,
  className,
}: QRCardProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!value) {
      setDataUrl(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setFailed(false);
    setDataUrl(null);
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1F1A17", light: "#FFFFFF" },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <section
      aria-label={title}
      className={cx(
        "rounded-card border border-border bg-surface p-4 text-center",
        className,
      )}
    >
      <div
        className="mx-auto flex items-center justify-center rounded-input border border-border bg-white p-3"
        style={{ width: size + 24, height: size + 24 }}
      >
        {!value ? (
          <p className="px-4 text-sm text-[#6B5F57]">No collection code yet.</p>
        ) : failed ? (
          <p role="alert" className="px-4 text-sm text-[#1F1A17]">
            Could not create the QR code. Show your order ID at the desk instead.
          </p>
        ) : dataUrl ? (
          <img
            src={dataUrl}
            width={size}
            height={size}
            alt={`QR code for ${title}`}
            className="block h-auto w-full"
            style={{ maxWidth: size }}
          />
        ) : (
          <Skeleton className="h-full w-full" rounded="md" />
        )}
      </div>
      <h3 className="mt-3 font-display text-lg font-semibold text-text">{title}</h3>
      {subtitle && <p className="mt-0.5 text-sm text-text">{subtitle}</p>}
      {caption && <p className="mt-1 text-xs leading-relaxed text-muted">{caption}</p>}
      {value && (
        <p className="num mt-2 break-all rounded-input bg-surface-2 px-2 py-1 text-[11px] text-muted">
          {value}
        </p>
      )}
    </section>
  );
}
