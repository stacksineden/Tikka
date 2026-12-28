"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { markFollowUpAction, saveAftercareAction, saveBackOfferAction, saveRebookDaysAction } from "@/app/app/follow-up-actions";
import { AFTERCARE_MAX, splitTips } from "@/lib/aftercare";
import { MemorySheet } from "@/components/birthdays/MemorySheet";
import { SendCard } from "@/components/loyalty/SendCard";
import { Sheet } from "@/components/today/Sheet";
import { plainWhy, type FollowUp } from "@/lib/follow-up";
import { waLink } from "@/lib/leads";

// Who to message (lib/follow-up.ts), kept to what an owner needs at a glance (27 Dec 2026): one list,
// each person with one plain reason and one button. Send opens WhatsApp on the owner's phone with the
// message written, and takes them off the list; tapping the person shows the message to read or change.
// What the messages say (tips, comeback offer, due dates) is folded at the bottom.

/** How many show before "See N more". */
const FIRST = 5;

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
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<FollowUp | null>(null);
  // The owner's own changes to a message, by row, kept while the screen is open.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const textOf = (x: FollowUp) => edits[rowKey(x)] ?? x.message;
  const [, start] = useTransition();

  const mark = (x: FollowUp, skipped: boolean) => {
    setOpen(null);
    setItems((list) => list.filter((y) => y !== x));
    setUndo(x);
    start(async () => {
      await markFollowUpAction({ phone: x.phone, kind: x.kind, ref: x.ref, skipped });
    });
  };
  const unmark = (x: FollowUp) => {
    setUndo(null);
    // Back where they were.
    setItems((list) => initial.filter((y) => y === x || list.includes(y)));
    start(async () => {
      await markFollowUpAction({ phone: x.phone, kind: x.kind, ref: x.ref, undo: true });
    });
  };

  const shown = all ? items : items.slice(0, FIRST);

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-heading">Who to message</h1>
        <p className="text-body text-ink-muted">{items.length ? "The message is already written. Tap Send." : "Nobody to message today. Check again tomorrow."}</p>
        {cameBack.came > 0 && (
          <p className="text-label text-success">
            {cameBack.came} {cameBack.came === 1 ? "client" : "clients"} came back after your message
          </p>
        )}
      </div>

      {shown.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">
          {shown.map((x) => (
            <Row key={rowKey(x)} x={x} text={textOf(x)} onOpen={() => setOpen(x)} onSent={() => mark(x, false)} />
          ))}
        </ul>
      )}
      {items.length > shown.length && (
        <button type="button" className="btn btn-secondary btn-lg w-full" onClick={() => setAll(true)}>
          See {items.length - shown.length} more
        </button>
      )}

      <details className="mt-2">
        <summary className="text-label min-h-11 cursor-pointer content-center text-ink-muted">Change what the messages say</summary>
        <div className="mt-2 grid gap-3">
          <OfferEditor offer={backOffer} fallback={defaultOffer} />
          <AftercareTips services={aftercare} />
          <DueBack services={services} />
        </div>
      </details>

      {undo && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center gap-2.5 rounded-card bg-ink px-4 py-3 text-surface-raised shadow-raised lg:bottom-8">
          <span className="text-body flex-1">{first(undo.name)} is off the list.</span>
          <button type="button" className="text-label min-h-11 px-2" onClick={() => unmark(undo)}>
            Undo
          </button>
        </div>
      )}

      {open?.memory && <MemorySheet name={open.name} phone={open.phone} memory={open.memory} plain={open.message} onSent={() => mark(open, false)} onSkip={() => mark(open, true)} onClose={() => setOpen(null)} />}
      {open && !open.memory && <Message x={open} text={textOf(open)} onText={(t) => setEdits((e) => ({ ...e, [rowKey(open)]: t }))} onSent={() => mark(open, false)} onSkip={() => mark(open, true)} onClose={() => setOpen(null)} />}
    </>
  );
}

const first = (name: string) => name.trim().split(/\s+/)[0] || name;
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

function Row({ x, text, onOpen, onSent }: { x: FollowUp; text: string; onOpen: () => void; onSent: () => void }) {
  const href = x.message && text.trim() ? waLink(x.phone, text.trim()) : null;
  return (
    <li className="flex items-center gap-3 pr-4">
      <button type="button" className="min-h-[72px] min-w-0 flex-1 py-3 pl-4 text-left" onClick={onOpen} aria-label={`${x.name}: ${plainWhy(x)}. See the message`}>
        <b className="block truncate text-[17px]">{x.name}</b>
        <span className="text-caption block text-ink-muted">{plainWhy(x)}</span>
      </button>
      {x.kind === "card" ? (
        <SendCard phone={x.phone} label="Send" />
      ) : x.memory ? (
        <button type="button" onClick={onOpen} aria-label={`Send to ${x.name}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill bg-brand px-5 text-sm font-semibold text-on-brand">
          Send
        </button>
      ) : (
        href && (
          <a href={href} target="_blank" rel="noopener" onClick={onSent} aria-label={`Send to ${x.name}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill bg-brand px-5 text-sm font-semibold text-on-brand">
            Send
          </a>
        )
      )}
    </li>
  );
}

/** One person: the message to read or change, Send, or take them off the list. */
function Message({ x, text, onText, onSent, onSkip, onClose }: { x: FollowUp; text: string; onText: (t: string) => void; onSent: () => void; onSkip: () => void; onClose: () => void }) {
  const href = x.message && text.trim() ? waLink(x.phone, text.trim()) : null;
  return (
    <Sheet title={x.name} onClose={onClose}>
      <p className="text-body text-ink-muted">{plainWhy(x)}</p>
      {x.message && <MessageBox x={x} text={text} onText={onText} className="mt-3" />}
      <div className="mt-3 grid gap-2">
        {x.kind === "card" ? (
          <SendCard phone={x.phone} label="Send card" />
        ) : (
          href && (
            <a href={href} target="_blank" rel="noopener" className="btn btn-primary btn-lg w-full" onClick={onSent}>
              <MessageCircle aria-hidden="true" /> Send to {first(x.name)}
            </a>
          )
        )}
        <div className="flex flex-wrap justify-center gap-x-6">
          {x.message && (
            <button type="button" className="text-label min-h-11 text-ink-muted" onClick={onSkip}>
              Don&apos;t message {first(x.name)}
            </button>
          )}
          {x.clientKey && (
            <Link href={`/app/leads/${encodeURIComponent(x.clientKey)}`} className="text-label inline-flex min-h-11 items-center text-ink-muted">
              See their visits
            </Link>
          )}
        </div>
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
        Your offer for clients who haven&apos;t been back in 2 months
      </label>
      <p className="text-caption text-ink-muted">
        A small free extra that goes in their message. Give it to them when they come in.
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
      <summary className="text-label min-h-11 cursor-pointer content-center">When are clients due back?</summary>
      <p className="text-caption mt-1 text-ink-muted">
        After this long with nothing booked, they show on this list. Regulars go by their own habit.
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
        Sent the morning after a visit. Write them the way you&apos;d say them.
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
