"use client";

import { useState } from "react";

/** Team logo that falls back to the owner's initial when the image host refuses it. */
export default function TeamLogo({ src, owner, className = "h-8 w-8" }: { src: string | null; owner: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  return src && !broken ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`${className} shrink-0 rounded-sm object-cover`}
      onError={() => setBroken(true)}
      ref={(el) => {
        // The error can fire before hydration attaches onError.
        if (el?.complete && el.naturalWidth === 0) setBroken(true);
      }}
    />
  ) : (
    <span className={`${className} font-display flex shrink-0 items-center justify-center rounded-sm border border-gold-deep bg-felt-deep text-xs text-gold`}>
      {owner.charAt(0)}
    </span>
  );
}
