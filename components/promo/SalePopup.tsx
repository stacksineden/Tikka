"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SantaHat } from "@/components/site/SantaHat";

// The Christmas sale pop-up (decided 10 Dec 2026): once per visitor, then not again for 3 days after
// it's closed; only on Tikka's own pages (homepage, For businesses, Tikka Studio), never on a
// business's page, a claim, a booking or a payment.

const QUIET_DAYS = 3;

type Props =
  | { kind: "plus"; endsAt: string; lastDay: string; price: string; was?: string }
  | { kind: "studio"; endsAt: string; lastDay: string; percent: number };

export function SalePopup(props: Props) {
  const [open, setOpen] = useState(false);
  const key = `tikka-sale-${props.kind}-closed`;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (Date.now() >= new Date(props.endsAt).getTime()) return;
    let closed = 0;
    try {
      closed = Number(localStorage.getItem(key) ?? 0);
    } catch {}
    if (closed && Date.now() - closed < QUIET_DAYS * 86_400_000) return;
    // A moment after they land, so it doesn't cover the page before they've seen it.
    const id = setTimeout(() => setOpen(true), 2500);
    return () => clearTimeout(id);
  }, [key, props.endsAt]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(key, String(Date.now()));
    } catch {}
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-3 sm:items-center" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sale-popup-h"
        className="relative w-full max-w-sm rounded-card bg-night p-6 pt-7 text-on-night shadow-card"
        data-theme="light"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-2 top-2 flex size-11 items-center justify-center rounded-pill text-on-night-muted hover:text-on-night"
        >
          <X size={22} aria-hidden="true" />
        </button>
        <div className="mb-3">
          <SantaHat height={64} still />
        </div>
        <p className="text-label text-gold">Christmas sale · until {props.lastDay}</p>
        {props.kind === "plus" ? (
          <>
            <h2 id="sale-popup-h" className="mt-1 text-[24px] leading-tight font-bold">
              Tikka Plus for <span className="font-mono">{props.price}</span>
              {props.was && <span className="text-[16px] font-normal text-on-night-muted"> (usually {props.was})</span>}
            </h2>
            <p className="text-body mt-2 text-on-night-muted">Your first month, once per business. December is your busiest month. Tikka Plus includes:</p>
            <ul className="text-body mt-3 grid gap-2">
              {[
                "A drop that brings new customers through the door",
                "A loyalty card that brings them back",
                "Bring them back: who hasn't come in lately",
                "The top of search, and 60 new photos a month",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check size={18} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
                  {f}
                </li>
              ))}
            </ul>
            <Link href="/app/plus" onClick={close} className="btn btn-lg mt-5 w-full rounded-pill bg-gold text-on-gold hover:bg-gold">
              Get Tikka Plus for {props.price}
            </Link>
          </>
        ) : (
          <>
            <h2 id="sale-popup-h" className="mt-1 text-[24px] leading-tight font-bold">
              {props.percent}% off every Tikka Studio project
            </h2>
            <p className="text-body mt-2 text-on-night-muted">
              Websites, content, ads and WhatsApp follow-up for your business, at half the price. Book your project by {props.lastDay}; the work can start later.
            </p>
            <Link href="/studio/contact" onClick={close} className="btn btn-lg mt-5 w-full rounded-pill bg-gold text-on-gold hover:bg-gold">
              Tell us about your project
            </Link>
          </>
        )}
        <button type="button" onClick={close} className="text-body mt-2 min-h-11 w-full text-on-night-muted">
          Not now
        </button>
      </div>
    </div>
  );
}
