import { useEffect, useState } from "react";

import { cx } from "../lib/cx";

export interface FoodImageProps {
  src?: string | null;
  alt: string;
  /** Wrapper classes (size, radius, etc.). */
  className?: string;
  /** Classes on the <img> itself (hover transforms, etc.). */
  imgClassName?: string;
  /** Letter shown while loading or if the photo fails. Defaults to the first letter of alt. */
  monogram?: string;
  /** Above-the-fold image: eager + high fetch priority. */
  priority?: boolean;
  sizes?: string;
}

/**
 * Food photo with a monogram fallback and a soft fade-in. Every photo is
 * served locally from /public/food, so lazy loading + async decode keeps the
 * seeded pages fast and the demo works offline.
 */
export function FoodImage({
  src,
  alt,
  className,
  imgClassName,
  monogram,
  priority = false,
  sizes,
}: FoodImageProps) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    setStatus("loading");
  }, [src]);

  const letter = (monogram ?? alt.trim().charAt(0) ?? "?").toUpperCase() || "?";
  const failed = !src || status === "error";

  return (
    <div
      role={failed ? "img" : undefined}
      aria-label={failed ? alt : undefined}
      className={cx("relative h-full w-full overflow-hidden bg-surface-2", className)}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/20 via-surface-2 to-surface"
      >
        <span
          className={cx(
            "font-display text-2xl font-semibold text-text/70 transition-opacity duration-500",
            !failed && status === "loaded" ? "opacity-0" : "opacity-100",
          )}
        >
          {letter}
        </span>
      </div>
      {!failed && (
        <img
          src={src}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          sizes={sizes}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          className={cx(
            "relative h-full w-full object-cover transition-[opacity,transform] duration-300 ease-out",
            status === "loaded" ? "opacity-100" : "opacity-0",
            imgClassName,
          )}
        />
      )}
    </div>
  );
}
