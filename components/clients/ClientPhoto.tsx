"use client";

import { useState } from "react";

// A client's picture: the photo the owner picked in the gallery ("Use as their picture"), drawn small by
// /api/client-photo, else their initials. Only the business ever sees it.

/** `className` gives the size (and the initials' text size). */
export function ClientPhoto({ id, name, className = "" }: { id?: string; name: string; className?: string }) {
  const [broken, setBroken] = useState<string>();
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-pill bg-brand-soft text-brand ${className}`} aria-hidden="true">
      {id && broken !== id ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, and already the size it's shown at
        <img src={id.startsWith("/") ? id : `/api/client-photo?id=${encodeURIComponent(id)}`} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={() => setBroken(id)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}

export function initials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "?";
}
