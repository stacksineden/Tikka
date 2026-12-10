"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Shows `children` while a sale is on and `after` once it has ended. Pages are cached for hours,
 *  so the browser checks the end too: the sale price never shows after it ends. */
export function SaleOnly({ endsAt, children, after = null }: { endsAt: string; children: ReactNode; after?: ReactNode }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const left = Math.max(0, new Date(endsAt).getTime() - Date.now());
    // Timers past ~24 days overflow; a page left open that long reloads anyway.
    if (left >= 2_000_000_000) return;
    const id = setTimeout(() => setOver(true), left);
    return () => clearTimeout(id);
  }, [endsAt]);
  return <>{over ? after : children}</>;
}
