"use client";

import { Check, ChevronDown, MessageCircle, Send, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { markFollowUpAction, saveAftercareAction, saveBackOfferAction, saveRebookDaysAction } from "@/app/app/follow-up-actions";
import { AFTERCARE_MAX, splitTips } from "@/lib/aftercare";
import { SendCard } from "@/components/loyalty/SendCard";
import { Sheet } from "@/components/today/Sheet";
import { FOLLOW_UP_KINDS, kindLabel, type FollowUp, type FollowUpKind } from "@/lib/follow-up";
import { waLink } from "@/lib/leads";

// Follow up (lib/follow-up.ts): one row per person, grouped by why, each with the message ready.
// Send opens WhatsApp on the owner's phone and records it; Done records it without sending; either
// way the row leaves (Undo brings it back). Send all goes through them one tap at a time: phones only
// open WhatsApp from a tap, so Tikka can't send them all at once.

const WHY: Record<FollowUpKind, string> = {
  started: "They picked a time on your page and left their name and number, but didn't finish. Message them while they still want it.",
  claimed: "Thank them today, while it's fresh, and get a time in your diary.",
  expiring: "Their reward runs out tomorrow. A reminder brings most of them in.",
  aftercare: "They came in yesterday. Tips for their service, and when to book the next one, while they still remember how good it felt.",
  birthday: "People plan their birthday look early. Message them now, before they book somewhere else.",
  unused: "They got your offer but haven't come in or booked yet. A friendly reminder brings them in before it runs out.",
  friend: "A friend they sent came in. Tell them their thank-you is waiting.",
  next_visit: "Their next-visit reward is waiting and they haven't booked yet.",
  review: "They came in recently. Reviews bring the next customers.",
  due: "Their usual time between visits has passed and nothing is booked.",
  card: "They've come in but haven't had their loyalty card yet.",
  back: "No visit in 2 months and nothing booked. Your offer below gives them a reason to come back.",
};

const GAPS: { days: number; label: string }[] = [
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 21, label: "3 weeks" },
  { days: 28, label: "4 weeks" },
  { days: 42, label: "6 weeks" },
  { days: 56, label: "8 weeks" },
  { days: 90, label: "3 months" },
  { days: 180, label: "6 months" },
  { days: 0, label: "Never (one-off, like bridal)" },
];
const gapLabel = (days: number) => GAPS.find((g) => g.days === days)?.label ?? `${days} days`;

export function FollowUpScreen({
  items: initial,
  cameBack,
  backOffer,
  defaultOffer,
  services,
  aftercare = [],
}: {
  items: FollowUp[];
  cameBack: { sent: number; came: number };
  backOffer: string | null;
  defaultOffer: string;
  services: { id: string; name: string; days: number | null; guess: number }[];
  aftercare?: { name: string; own: string | null; ready: string[] }[];
}) {
  const [items, setItems] = useState(initial);
  const [undo, setUndo] = useState<FollowUp | null>(null);
  const [stepping, setStepping] = useState(false);
  // The owner's own changes to a message, by row, kept while the screen is open.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const textOf = (x: FollowUp) => edits[rowKey(x)] ?? x.message;
  const setText = (x: FollowUp, t: string) => setEdits((e) => ({ ...e, [rowKey(x)]: t }));
  const [, start] = useTransition();

  const mark = (x: FollowUp, skipped: boolean) => {
    setItems((list) => list.filter((y) => y !== x));
    setUndo(skipped ? x : null);
    start(async () => {
      await markFollowUpAction({ phone: x.phone, kind: x.kind, ref: x.ref, skipped });
    });
  };
  const unmark = (x: FollowUp) => {
    setUndo(null);
    setItems((list) => [...list, x]);
    start(async () => {
      await markFollowUpAction({ phone: x.phone, kind: x.kind, ref: x.ref, undo: true });
    });
  };

  const sendable = items.filter((x) => x.kind !== "card");
  const groups = FOLLOW_UP_KINDS.map((k) => ({ ...k, rows: items.filter((x) => x.kind === k.id) })).filter((g) => g.rows.length);

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-heading">Follow up</h1>
        <p className="text-body text-ink-muted">
          {items.length
            ? `${items.length} ${items.length === 1 ? "person" : "people"} to message today. Tap Send and WhatsApp opens with the message ready. Tap "See or change the message" to put it in your own words.`
            : "Nobody to message right now. Check back tomorrow: people show here when they claim, when their reward is about to run out, and when they're due back."}
        </p>
      </div>

      {sendable.length > 1 && (
        <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => setStepping(true)}>
          <Send aria-hidden="true" /> Send all {sendable.length}, one tap each
        </button>
      )}

      {groups.map((g) => (
        <section key={g.id} className="grid gap-2" aria-labelledby={`fu-${g.id}`}>
          <div>
            <h2 id={`fu-${g.id}`} className="text-[19px] font-bold">
              {g.label} <span className="text-ink-muted">· {g.rows.length}</span>
            </h2>
            <p className="text-caption text-ink-muted">{WHY[g.id]}</p>
            {g.id === "back" && cameBack.sent > 0 && (
              <p className="text-caption mt-0.5 font-semibold text-success">
                {cameBack.came} of {cameBack.sent} you messaged came back
              </p>
            )}
          </div>
          <ul className="grid gap-2">
            {g.rows.slice(0, 40).map((x) => (
              <Row key={rowKey(x)} x={x} text={textOf(x)} onText={(t) => setText(x, t)} onSent={() => mark(x, false)} onDone={() => mark(x, true)} />
            ))}
          </ul>
          {g.rows.length > 40 && <p className="text-caption text-ink-muted">And {g.rows.length - 40} more after these.</p>}
          {g.id === "back" && <OfferEditor offer={backOffer} fallback={defaultOffer} />}
        </section>
      ))}

      <AftercareTips services={aftercare} />
      <DueBack services={services} />

      {undo && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center gap-2.5 rounded-card bg-ink px-4 py-3 text-surface-raised shadow-raised lg:bottom-8">
          <span className="text-body flex-1">Done. {undo.name.split(/\s+/)[0]} is off today&apos;s list.</span>
          <button type="button" className="text-label min-h-11 px-2" onClick={() => unmark(undo)}>
            Undo
          </button>
        </div>
      )}

      {stepping && <SendAll items={sendable.filter((x) => items.includes(x))} textOf={textOf} onText={setText} onSent={(x) => mark(x, false)} onSkip={(x) => mark(x, true)} onClose={() => setStepping(false)} />}
    </>
  );
}

const rowKey = (x: FollowUp) => `${x.phone}-${x.kind}-${x.ref}`;
const MAX_MESSAGE = 1000;

/** The message, editable: what's in the box is what WhatsApp opens with. */
function MessageBox({ x, text, onText, className = "" }: { x: FollowUp; text: string; onText: (t: string) => void; className?: string }) {
  const changed = text !== x.message;
  const empty = !text.trim();
  return (
    <div className={`grid gap-1 ${className}`}>
      <label htmlFor={`msg-${rowKey(x)}`} className="sr-only">
        Message to {x.name}
      </label>
      <textarea
        id={`msg-${rowKey(x)}`}
        value={text}
        onChange={(e) => onText(e.target.value.slice(0, MAX_MESSAGE))}
        rows={Math.min(9, Math.max(4, Math.ceil(text.length / 38)))}
        className="text-body w-full resize-y rounded-md border border-line bg-surface p-3"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-caption text-ink-muted">{empty ? "Write something before you send." : changed ? "Your words. Send uses this." : "Change anything you like before you send."}</span>
        {changed && (
          <button type="button" className="text-caption min-h-11 shrink-0 px-1 font-semibold text-brand" onClick={() => onText(x.message)}>
            Use ours again
          </button>
        )}
      </div>
    </div>
  );
}

function Who({ x }: { x: FollowUp }) {
  return (
    <>
      <b className="block truncate text-[17px]">{x.name}</b>
      <span className="text-caption block text-ink-muted">{x.why}</span>
      {x.also.length > 0 && <span className="text-caption block text-ink-muted">Also: {x.also.map((k) => kindLabel(k).toLowerCase()).join(", ")}</span>}
    </>
  );
}

function Row({ x, text, onText, onSent, onDone }: { x: FollowUp; text: string; onText: (t: string) => void; onSent: () => void; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const href = x.message && text.trim() ? waLink(x.phone, text.trim()) : null;
  return (
    <li className="grid gap-2 rounded-card border border-line bg-surface-raised px-4 py-3">
      <div className="flex items-start gap-3">
        {x.clientKey ? (
          <Link href={`/app/leads/${encodeURIComponent(x.clientKey)}`} className="min-w-0 flex-1">
            <Who x={x} />
          </Link>
        ) : (
          <div className="min-w-0 flex-1">
            <Who x={x} />
          </div>
        )}
        {x.kind === "card" ? (
          <SendCard phone={x.phone} label="Send card" />
        ) : (
          href && (
            <a href={href} target="_blank" rel="noopener" onClick={onSent} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill border border-brand bg-brand px-4 text-sm font-semibold text-on-brand">
              <MessageCircle size={16} aria-hidden="true" /> Send
            </a>
          )
        )}
      </div>
      {x.message && (
        <div className="flex items-center gap-2">
          <button type="button" className="text-caption inline-flex min-h-11 flex-1 items-center gap-1 text-left text-ink-muted" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <ChevronDown size={14} className={open ? "rotate-180" : ""} aria-hidden="true" /> {open ? "Hide the message" : "See or change the message"}
          </button>
          <button type="button" className="text-caption inline-flex min-h-11 items-center gap-1 px-2 font-semibold text-ink-muted" onClick={onDone}>
            <Check size={14} aria-hidden="true" /> Done
          </button>
        </div>
      )}
      {open && <MessageBox x={x} text={text} onText={onText} />}
    </li>
  );
}

/** Send all: one person at a time, a tap each (phones only open WhatsApp from a tap). */
function SendAll({
  items,
  textOf,
  onText,
  onSent,
  onSkip,
  onClose,
}: {
  items: FollowUp[];
  textOf: (x: FollowUp) => string;
  onText: (x: FollowUp, t: string) => void;
  onSent: (x: FollowUp) => void;
  onSkip: (x: FollowUp) => void;
  onClose: () => void;
}) {
  const [list] = useState(items);
  const [i, setI] = useState(0);
  const x = list[i];
  const next = () => setI((n) => n + 1);
  if (!x)
    return (
      <Sheet title="All done" onClose={onClose}>
        <p className="text-body">You&apos;ve been through everyone on today&apos;s list. Nice one.</p>
        <button type="button" className="btn btn-primary btn-lg mt-4 w-full" onClick={onClose}>
          Close
        </button>
      </Sheet>
    );
  const text = textOf(x);
  const href = text.trim() ? waLink(x.phone, text.trim()) : null;
  return (
    <Sheet title={`${i + 1} of ${list.length}: ${x.name}`} onClose={onClose}>
      <p className="text-caption text-ink-muted">
        {kindLabel(x.kind)} · {x.why}
      </p>
      <MessageBox key={rowKey(x)} x={x} text={text} onText={(t) => onText(x, t)} className="mt-3" />
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noopener"
          className="btn btn-primary btn-lg mt-4 w-full"
          onClick={() => {
            onSent(x);
            next();
          }}
        >
          <MessageCircle aria-hidden="true" /> Send to {x.name.split(/\s+/)[0]}
        </a>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn btn-secondary btn-lg"
          onClick={() => {
            onSkip(x);
            next();
          }}
        >
          <Check aria-hidden="true" /> Done, skip
        </button>
        <button type="button" className="btn btn-secondary btn-lg" onClick={onClose}>
          <X aria-hidden="true" /> Stop here
        </button>
      </div>
    </Sheet>
  );
}

/** The comeback offer in the owner's words (empty: the trade's default). */
function OfferEditor({ offer, fallback }: { offer: string | null; fallback: string }) {
  const [text, setText] = useState(offer ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-2 rounded-card border border-line bg-surface-raised p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveBackOfferAction(text);
          setSaved(r.ok);
          setError(r.ok ? "" : (r.error ?? "That didn't save."));
        });
      }}
    >
      <label htmlFor="back-offer" className="text-label">
        Your offer for customers who haven&apos;t been back in 2 months
      </label>
      <p className="text-caption text-ink-muted">
        It goes in the messages above: &quot;…here&apos;s something just for you: <b>{text.trim() || fallback}</b> on your next visit.&quot; Tikka doesn&apos;t keep track of it, so give it to them
        when they come in. A free extra works better than a small discount.
      </p>
      <div className="flex gap-2">
        <input
          id="back-offer"
          className="input min-w-0 flex-1"
          value={text}
          maxLength={60}
          placeholder={fallback}
          onChange={(e) => (setText(e.target.value), setSaved(false))}
        />
        <button type="submit" className="btn btn-secondary shrink-0" disabled={pending}>
          {saved ? "Saved" : "Save"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

/** "When are customers due back?": each service's gap, or Tikka's guess. */
function DueBack({ services }: { services: { id: string; name: string; days: number | null; guess: number }[] }) {
  const [days, setDays] = useState(() => Object.fromEntries(services.map((s) => [s.id, s.days])));
  const [, start] = useTransition();
  if (!services.length) return null;
  return (
    <details className="rounded-card border border-line bg-surface-raised p-4">
      <summary className="text-label min-h-11 cursor-pointer content-center">When are customers due back?</summary>
      <p className="text-caption mt-1 text-ink-muted">
        After this long, a customer with nothing booked shows under Due back. Customers with 3 or more visits go by their own habit.
      </p>
      <ul className="mt-3 grid gap-3">
        {services.map((s) => (
          <li key={s.id} className="grid gap-1">
            <label htmlFor={`gap-${s.id}`} className="text-body font-semibold">
              {s.name}
            </label>
            <select
              id={`gap-${s.id}`}
              className="input"
              value={days[s.id] === null ? "" : String(days[s.id])}
              onChange={(e) => {
                const v = e.target.value === "" ? null : Number(e.target.value);
                setDays((d) => ({ ...d, [s.id]: v }));
                start(async () => {
                  await saveRebookDaysAction(s.id, v);
                });
              }}
            >
              <option value="">{s.guess ? `Tikka's guess: ${gapLabel(s.guess)}` : "Tikka's guess: never"}</option>
              {GAPS.map((g) => (
                <option key={g.days} value={g.days}>
                  {g.label}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** "Aftercare tips": what goes the morning after a visit, per service, in the owner's own words. */
function AftercareTips({ services }: { services: { name: string; own: string | null; ready: string[] }[] }) {
  if (!services.length) return null;
  return (
    <details className="rounded-card border border-line bg-surface-raised p-4">
      <summary className="text-label min-h-11 cursor-pointer content-center">Aftercare tips</summary>
      <p className="text-caption mt-1 text-ink-muted">
        The morning after a visit, Aftercare shows up here with these tips, when they&apos;re due back and your booking link. Write them the way you&apos;d say them.
      </p>
      <ul className="mt-3 grid gap-3">
        {services.map((s) => (
          <AftercareRow key={s.name} s={s} />
        ))}
      </ul>
    </details>
  );
}

function AftercareRow({ s }: { s: { name: string; own: string | null; ready: string[] } }) {
  const [own, setOwn] = useState(s.own);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(own ?? s.ready.join("\n"));
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const tips = own === null ? s.ready : splitTips(own);
  const save = (v: string | null) =>
    start(async () => {
      setNote("");
      const r = await saveAftercareAction(s.name, v).catch(() => ({ ok: false, error: "That didn't save. Try again." }));
      if (!r.ok) return setNote(r.error ?? "That didn't save.");
      setOwn(v);
      if (v === null) setText(s.ready.join("\n"));
      setOpen(false);
    });
  return (
    <li className="grid gap-2 rounded-md border border-line p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold">{s.name}</p>
          <p className="text-caption text-ink-muted">
            {tips.length ? `${own === null ? "Tikka's tips" : "Your tips"}: ${tips.slice(0, 2).join(" · ")}${tips.length > 2 ? " …" : ""}` : own === "" ? "No aftercare for this" : "No tips yet: write your own to send aftercare"}
          </p>
        </div>
        <button type="button" className="text-label min-h-11 shrink-0 px-2 text-brand" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "Close" : "Change"}
        </button>
      </div>
      {open && (
        <div className="grid gap-2">
          <label htmlFor={`care-${s.name}`} className="text-caption text-ink-muted">
            One tip per line
          </label>
          <textarea id={`care-${s.name}`} className="input min-h-32" value={text} maxLength={AFTERCARE_MAX} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn btn-primary min-h-12" disabled={pending || !text.trim()} onClick={() => save(text)}>
            Save my tips
          </button>
          <div className="flex flex-wrap gap-x-4">
            {own !== null && s.ready.length > 0 && (
              <button type="button" className="text-label min-h-11 text-ink-muted underline underline-offset-4" disabled={pending} onClick={() => save(null)}>
                Use Tikka&apos;s tips
              </button>
            )}
            {own !== "" && (
              <button type="button" className="text-label min-h-11 text-ink-muted underline underline-offset-4" disabled={pending} onClick={() => save("")}>
                No aftercare for this
              </button>
            )}
          </div>
          {note && (
            <p role="alert" className="text-caption text-danger">
              {note}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
