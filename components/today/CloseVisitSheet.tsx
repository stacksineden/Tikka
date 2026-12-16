"use client";

// "Close this visit" (16 Dec 2026): an old visit they came to that was never closed. Take payment records
// money as paid today, which made a ₦20,000 transfer from November show as "came in today" (Mrs at Maril
// kay). Here the owner says what really happened: a payment link they already paid for it, what they paid
// on top and on which day, what they still owe. Money paid before today stays on its own day.

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { depositLinkOptionsAction } from "@/app/app/bookings-actions";
import { closeVisitAction } from "@/app/app/today-actions";
import { watParts } from "@/lib/bookings";
import type { DayItem } from "./DayRow";
import { Chip, NairaInput, Sheet } from "./Sheet";

type Link = { id: string; kobo: number; note: string; paidAt: string };

const METHODS = [
  ["cash", "Cash"],
  ["transfer", "Transfer"],
  ["card", "Card"],
] as const;

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
const longDay = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" });

export function CloseVisitSheet({ x, onClose, onDone }: { x: DayItem; onClose: () => void; onDone: (message: string) => void }) {
  const router = useRouter();
  const first = x.name.trim().split(/\s+/)[0] || x.name;
  const visitDay = watParts(x.at).day;
  const today = watParts(new Date()).day;
  const [links, setLinks] = useState<Link[] | null>(x.paidKobo > 0 ? [] : null);
  const [linkId, setLinkId] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [moreNaira, setMoreNaira] = useState(0);
  const [method, setMethod] = useState<"cash" | "transfer" | "card" | null>(null);
  const [sameDay, setSameDay] = useState(true);
  const [day, setDay] = useState(visitDay);
  const [owe, setOwe] = useState(false);
  const [oweNaira, setOweNaira] = useState(0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  // Nothing recorded as paid yet: a payment link they paid around then may be this visit's money.
  useEffect(() => {
    if (x.paidKobo > 0 || !x.bookingId) return;
    depositLinkOptionsAction(x.bookingId)
      .then((l) => setLinks(l))
      .catch(() => setLinks([]));
  }, [x.bookingId, x.paidKobo]);

  const link = links?.find((l) => l.id === linkId);
  const paidSoFar = x.paidKobo + (link?.kobo ?? 0);
  // With nothing paid so far, the question is what they paid, not what they paid on top.
  const moreOpen = more || paidSoFar === 0;
  const moreKobo = moreOpen ? moreNaira * 100 : 0;
  const owedKobo = owe ? oweNaira * 100 : 0;
  const total = paidSoFar + moreKobo + owedKobo;
  const paidOn = sameDay ? visitDay : day;
  const ok =
    total > 0 &&
    links !== null &&
    (!moreOpen || moreNaira === 0 || (!!method && /^\d{4}-\d{2}-\d{2}$/.test(paidOn) && paidOn <= today)) &&
    (!owe || oweNaira > 0) &&
    !(more && moreNaira === 0);

  function save() {
    setError("");
    start(async () => {
      const r = await closeVisitAction({ bookingId: x.bookingId!, linkId: linkId ?? undefined, moreNaira: moreOpen ? moreNaira : 0, method: method ?? undefined, paidOn, owedNaira: owe ? oweNaira : 0, phone: x.phone }).catch(() => ({ ok: false as const, error: "That didn't work. Try again." }));
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone(
        `Closed. ${first}'s visit on ${longDay(visitDay)}: ${naira(total)}${owedKobo > 0 ? `, ${naira(owedKobo)} still to pay` : ", paid in full"}. Nothing was added to today${moreKobo > 0 && paidOn === today ? " except what they paid today" : ""}.${r.loyalty ? ` ${r.loyalty}` : ""}`,
      );
    });
  }

  return (
    <Sheet title={`Close ${first}'s visit`} onClose={onClose}>
      <p className="text-body text-ink-muted">
        {x.what} on {longDay(visitDay)}. Say what really happened. Money paid before today stays on the day it was paid.
      </p>

      {links === null && (
        <p className="text-body inline-flex items-center gap-2 text-ink-muted">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Looking for their payments…
        </p>
      )}

      {x.paidKobo === 0 && links && links.length > 0 && (
        <div className="grid gap-2">
          <span className="text-label">Did {first} pay for it with one of these payment links?</span>
          {links.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={linkId === l.id}
              onClick={() => setLinkId(linkId === l.id ? null : l.id)}
              className={`flex min-h-13 items-center justify-between gap-3 rounded-card border px-4 py-3 text-left ${linkId === l.id ? "border-brand bg-brand-soft" : "border-line-strong bg-surface-raised"}`}
            >
              <span className="min-w-0">
                <b className="block">{naira(l.kobo)}</b>
                <span className="text-caption text-ink-muted">
                  {l.note ? `${l.note} · ` : ""}paid {dayText(l.paidAt)}
                </span>
              </span>
              {linkId === l.id && <Check size={20} className="shrink-0 text-brand" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}

      {paidSoFar > 0 && (
        <p className="text-body rounded-md bg-success-soft px-4 py-3 text-success">
          <b>{naira(paidSoFar)} paid so far</b>
          {link ? ` by payment link on ${dayText(link.paidAt)}` : x.paidNote ? ` ${x.paidNote}` : ""}.
        </p>
      )}

      {paidSoFar > 0 && (
        <div className="grid gap-1.5">
          <span className="text-label">Was that everything for this visit?</span>
          <div className="flex flex-wrap gap-2">
            <Chip on={!more && !owe} onClick={() => (setMore(false), setOwe(false), setError(""))}>
              Yes, that was everything
            </Chip>
            <Chip on={more} onClick={() => (setMore(!more), setError(""))}>
              They paid more
            </Chip>
            <Chip on={owe} onClick={() => (setOwe(!owe), setError(""))}>
              They still owe
            </Chip>
          </div>
        </div>
      )}

      {moreOpen && (
        <div className="grid gap-3 rounded-card border border-line p-3.5">
          <div className="grid gap-1.5">
            <label htmlFor="cv-more" className="text-label">
              {paidSoFar > 0 ? "How much more did they pay?" : "What did they pay for it?"}
            </label>
            <NairaInput id="cv-more" value={moreNaira} onChange={(n) => (setMoreNaira(n), setError(""))} label="What they paid" />
          </div>
          {moreNaira > 0 && (
            <>
              <div className="grid gap-1.5">
                <span className="text-label">How?</span>
                <div className="flex flex-wrap gap-2">
                  {METHODS.map(([m, label]) => (
                    <Chip key={m} on={method === m} onClick={() => (setMethod(m), setError(""))}>
                      {label}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="grid gap-1.5">
                <span className="text-label">When?</span>
                <div className="flex flex-wrap gap-2">
                  <Chip on={sameDay} onClick={() => setSameDay(true)}>
                    On the day ({longDay(visitDay)})
                  </Chip>
                  <Chip on={!sameDay} onClick={() => setSameDay(false)}>
                    Another day
                  </Chip>
                </div>
                {!sameDay && <input type="date" aria-label="The day they paid" className="input h-12" value={day} min={visitDay} max={today} onChange={(e) => setDay(e.target.value)} />}
              </div>
            </>
          )}
        </div>
      )}

      {(owe || paidSoFar === 0) && (
        <div className="grid gap-1.5">
          {paidSoFar === 0 && !owe ? (
            <button type="button" className="text-label justify-self-start py-2 text-brand" onClick={() => setOwe(true)}>
              They still owe something
            </button>
          ) : (
            <>
              <label htmlFor="cv-owe" className="text-label">
                How much do they still owe?
              </label>
              <NairaInput id="cv-owe" value={oweNaira} onChange={(n) => (setOweNaira(n), setError(""))} label="Still owed" />
              <span className="text-caption text-ink-muted">It goes under People who owe you.</span>
            </>
          )}
        </div>
      )}

      {total > 0 && (
        <p className="text-body font-semibold">
          This visit: {naira(total)} · {owedKobo > 0 ? `${naira(owedKobo)} still to pay` : "paid in full"}
        </p>
      )}

      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!ok || pending} onClick={save}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Close this visit
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}
