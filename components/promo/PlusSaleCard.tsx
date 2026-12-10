"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// On Today during the Christmas sale, for owners without Tikka Plus who haven't used their one month
// at the sale price (the server says so). "Not now" hides it on this phone for 3 days.

const KEY = "tikka-sale-today-closed";
const QUIET_DAYS = 3;

export function PlusSaleCard({ price, was, lastDay, endsAt }: { price: string; was: string | null; lastDay: string; endsAt: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (Date.now() >= new Date(endsAt).getTime()) return;
    let closed = 0;
    try {
      closed = Number(localStorage.getItem(KEY) ?? 0);
    } catch {}
    if (closed && Date.now() - closed < QUIET_DAYS * 86_400_000) return;
    // After the first paint, so the server's page and the phone's agree.
    const id = setTimeout(() => setShow(true), 0);
    return () => clearTimeout(id);
  }, [endsAt]);
  if (!show) return null;
  return (
    <section className="grid gap-3 rounded-card bg-night p-4 text-on-night" data-theme="light" aria-labelledby="t-sale">
      <div>
        <p className="text-label text-gold">Christmas sale · until {lastDay}</p>
        <h2 id="t-sale" className="mt-0.5 text-[19px] leading-snug font-bold">
          Tikka Plus for <span className="font-mono">{price}</span>
          {was && <span className="text-[15px] font-normal text-on-night-muted"> (usually {was})</span>}
        </h2>
        <p className="text-body mt-1 text-on-night-muted">
          Your first month, once. A drop for new customers, your loyalty card, Bring them back, the top of search and 60 new photos a month.
        </p>
      </div>
      <div className="flex gap-2">
        <Link href="/app/plus" className="btn min-h-12 flex-1 rounded-pill bg-gold text-on-gold hover:bg-gold">
          Get Tikka Plus
        </Link>
        <button
          type="button"
          className="btn btn-ghost min-h-12 rounded-pill text-on-night-muted"
          onClick={() => {
            setShow(false);
            try {
              localStorage.setItem(KEY, String(Date.now()));
            } catch {}
          }}
        >
          Not now
        </button>
      </div>
    </section>
  );
}
