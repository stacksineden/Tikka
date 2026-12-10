"use client";

import { CircleAlert, MessageCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { dismissUnpaidAction } from "@/app/app/unpaid-actions";
import { naira } from "@/lib/format";
import { waLink } from "@/lib/leads";

// "Didn't finish paying" (Today and Calendar): customers who picked a time and opened the payment
// but didn't pay, in the last 3 days. The owner messages them from their own WhatsApp, or says Done.

export interface UnpaidRow {
  id: string;
  firstName: string;
  phone: string;
  service: string;
  startsAt: string;
  priceKobo: number;
  depositKobo: number;
  tries: number;
  askedKobo: number | null;
}

function when(iso: string): string {
  return new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function unpaidMessage(r: Pick<UnpaidRow, "firstName" | "service" | "startsAt">, business: string): string {
  return `Hi ${r.firstName}, it's ${business}. I saw you tried to book ${r.service} for ${when(r.startsAt)} but the payment didn't go through. Do you still want that time? I can book you in.`;
}

export function UnpaidHolds({ rows, business }: { rows: UnpaidRow[]; business: string }) {
  const [gone, setGone] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const list = rows.filter((r) => !gone.includes(r.id));
  if (list.length === 0) return null;
  return (
    <section className="grid gap-3 rounded-card border-2 border-danger/40 bg-surface-raised p-4" aria-labelledby="unpaid-h">
      <div className="flex items-start gap-3">
        <CircleAlert size={22} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="unpaid-h" className="text-[17px] leading-snug font-bold">
            {list.length === 1 ? "1 customer didn't finish paying" : `${list.length} customers didn't finish paying`}
          </h2>
          <p className="text-caption text-ink-muted">They picked a time and opened the payment, but it didn&apos;t go through, so they aren&apos;t booked. Message them to book them in.</p>
        </div>
      </div>
      <ul className="grid gap-2">
        {list.map((r) => {
          const href = waLink(r.phone, unpaidMessage(r, business));
          return (
            <li key={r.id} className="grid gap-2 rounded-md bg-surface-sunken p-3">
              <p className="text-body">
                <b>{r.firstName}</b> wanted {r.service} for {when(r.startsAt)}
              </p>
              <p className="text-caption text-ink-muted">
                Price {naira(r.priceKobo / 100)}
                {r.askedKobo ? ` · asked to pay ${naira(r.askedKobo / 100)}` : ""}
                {r.tries > 1 ? ` · tried ${r.tries} times` : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                {href && (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="btn min-h-11 rounded-pill px-4">
                    <MessageCircle aria-hidden="true" /> Message {r.firstName}
                  </a>
                )}
                <button
                  type="button"
                  disabled={pending}
                  className="btn btn-secondary min-h-11 rounded-pill px-4"
                  onClick={() =>
                    start(async () => {
                      const res = await dismissUnpaidAction(r.id);
                      if (res.ok) setGone((g) => [...g, r.id]);
                    })
                  }
                >
                  Done, remove
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
