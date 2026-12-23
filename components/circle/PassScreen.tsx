"use client";

// Passing a job (lib/pass-job.ts), for the owner: pick someone and your share, ask them, then ask the
// customer. One next thing at a time; every message goes from the owner's own WhatsApp.

import { Check, ChevronDown, Loader2, MessageCircle, Plus, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelPassAction, passSentAction, settlePassAction, startPassAction } from "@/app/app/pass-actions";
import { jobUrl, type CircleMember } from "@/lib/circle";
import { dayLabel, passUrl, timeLabel } from "@/lib/bookings";
import { naira } from "@/lib/format";
import { waLink } from "@/lib/leads";
import { askCustomerMessage, askPassMessage, askShareMessage, MAX_SHARE, movedToMessage, passMoney, sentMessage, SHARES, type JobPass, type PassMoney } from "@/lib/pass-job";
import { MemberSheet } from "./MemberSheet";

const n = (kobo: number) => naira(kobo / 100);
const first = (s: string) => s.trim().split(/\s+/)[0];

export interface PassableBooking {
  id: string;
  firstName: string;
  service: string;
  startsAt: string;
  totalKobo: number;
  paidKobo: number;
}

export function PassScreen({ b, pass, people, businessName, site, now }: { b: PassableBooking; pass: JobPass | null; people: CircleMember[]; businessName: string; site: string; now: string }) {
  const [picking, setPicking] = useState(false);
  const them = first(b.firstName);
  const live = pass && pass.state !== "off" && !picking ? pass : null;
  const who = live ? first(live.name) : "";
  const head = !live
    ? "Pass this job"
    : live.state === "moved"
      ? `${who} is doing this job`
      : live.state === "declined"
        ? `${who} can't take it`
        : live.state === "refused"
          ? `${them} wants to stay with you`
          : live.state === "accepted" || live.state === "customer"
            ? `${who} said yes`
            : `Passing this job to ${who}`;
  return (
    <>
      <div className="grid gap-1">
        <Link href="/app/bookings" className="text-label inline-flex min-h-11 items-center text-ink-muted">
          ← Calendar
        </Link>
        <h1 className="text-heading">{head}</h1>
        <p className="text-body text-ink-muted">
          {b.firstName} · {b.service} · {dayLabel(b.startsAt)}, {timeLabel(b.startsAt)}
        </p>
      </div>
      {live ? (
        <Progress key={live.state} p={live} businessName={businessName} site={site} past={Date.parse(b.startsAt) <= Date.parse(now)} onPick={() => setPicking(true)} />
      ) : (
        <Pick b={b} people={people} before={pass ?? undefined} onDone={() => setPicking(false)} onBack={picking ? () => setPicking(false) : undefined} />
      )}
    </>
  );
}

function Sums({ m, percent, name, customer, moved }: { m: PassMoney; percent: number; name: string; customer: string; moved?: boolean }) {
  const who = first(name);
  const row = "flex justify-between gap-3";
  return (
    <dl className="text-body grid gap-1.5 rounded-card bg-surface-sunken px-4 py-3">
      <div className={row}>
        <dt>{customer}&apos;s price</dt>
        <dd>{n(m.totalKobo)}</dd>
      </div>
      {m.paidKobo > 0 && (
        <div className={row}>
          <dt>Already paid to you</dt>
          <dd>{n(m.paidKobo)}</dd>
        </div>
      )}
      <div className={row}>
        <dt>
          {customer} {moved ? "pays" : "will pay"} {who}
        </dt>
        <dd>{n(m.leftKobo)}</dd>
      </div>
      {m.owedKobo !== 0 && (
        <div className={row}>
          <dt>{m.owedKobo > 0 ? `You send ${who}` : `${who} sends you`}</dt>
          <dd>{n(Math.abs(m.owedKobo))}</dd>
        </div>
      )}
      <div className={`${row} border-t border-line pt-1.5 font-bold`}>
        <dt>You keep ({percent}%)</dt>
        <dd>{n(m.shareKobo)}</dd>
      </div>
      <div className={`${row} font-bold`}>
        <dt>{who} gets</dt>
        <dd>{n(m.totalKobo - m.shareKobo)}</dd>
      </div>
    </dl>
  );
}

function Pick({ b, people, before, onDone, onBack }: { b: PassableBooking; people: CircleMember[]; before?: JobPass; onDone: () => void; onBack?: () => void }) {
  const router = useRouter();
  // Someone who just said no isn't offered again.
  const list = before && (before.state === "declined" || before.state === "refused") ? people.filter((m) => m.id !== before.memberId) : people;
  const [who, setWho] = useState<CircleMember | null>(list.length === 1 ? list[0] : null);
  const [added, setAdded] = useState<CircleMember | null>(null);
  const [share, setShare] = useState<number | null>(before?.percent ?? null);
  const [own, setOwn] = useState(before && !(SHARES as readonly number[]).includes(before.percent) ? String(before.percent) : "");
  const [typing, setTyping] = useState(!!own);
  const [newOne, setNewOne] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const them = first(b.firstName);
  const all = added && !list.some((m) => m.id === added.id) ? [added, ...list] : list;
  const go = () =>
    start(async () => {
      if (!who) return setError("Pick someone first.");
      if (share === null) return setError("Say what you keep.");
      const r = await startPassAction(b.id, who.id, share).catch(() => ({ ok: false as const, error: "Couldn't connect. Try again." }));
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone();
    });
  const chip = (on: boolean) => `min-h-12 rounded-pill border px-4 text-[15px] font-semibold ${on ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface-raised"}`;
  return (
    <>
      <section className="grid gap-2" aria-labelledby="pj-who">
        <h2 id="pj-who" className="text-title">
          Who can do it for you?
        </h2>
        {all.map((m) => (
          <button key={m.id} type="button" aria-pressed={who?.id === m.id} onClick={() => (setWho(m), setError(""))} className={`flex min-h-14 items-center justify-between gap-3 rounded-card border px-4 py-2 text-left ${who?.id === m.id ? "border-brand bg-brand-soft" : "border-line bg-surface-raised"}`}>
            <span className="min-w-0">
              <b className="block [overflow-wrap:anywhere]">{m.name}</b>
              <span className="text-caption text-ink-muted">{m.does}</span>
            </span>
            {who?.id === m.id && <Check size={20} className="shrink-0 text-brand" aria-hidden="true" />}
          </button>
        ))}
        <button type="button" className="btn btn-secondary min-h-12 rounded-pill" onClick={() => setNewOne(true)}>
          <Plus aria-hidden="true" /> Someone new
        </button>
      </section>

      {who && (
        <section className="grid gap-3" aria-labelledby="pj-share">
          <div className="grid gap-1">
            <h2 id="pj-share" className="text-title">
              What do you keep?
            </h2>
            <p className="text-caption text-ink-muted">
              For bringing the customer. {them}&apos;s price doesn&apos;t change.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {SHARES.map((s) => (
              <button key={s} type="button" aria-pressed={!typing && share === s} className={chip(!typing && share === s)} onClick={() => (setShare(s), setTyping(false), setError(""))}>
                {s === 0 ? "Nothing" : `${s}%`}
              </button>
            ))}
            <button type="button" aria-pressed={typing} className={chip(typing)} onClick={() => (setTyping(true), setShare(own ? Number(own) : null))}>
              Other
            </button>
          </div>
          {typing && (
            <label className="grid gap-1.5">
              <span className="text-label">Your share, in %</span>
              <input
                className="input h-12 max-w-32"
                inputMode="numeric"
                autoFocus
                value={own}
                placeholder="e.g. 25"
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 2);
                  setOwn(v);
                  setShare(v ? Number(v) : null);
                  setError(Number(v) > MAX_SHARE ? `${MAX_SHARE}% at most.` : "");
                }}
              />
            </label>
          )}
          {share !== null && share <= MAX_SHARE && <Sums m={passMoney(b.totalKobo, b.paidKobo, share)} percent={share} name={who.name} customer={them} />}
        </section>
      )}

      {who && (
        <div className="grid gap-2">
          <button type="button" className="btn btn-primary btn-lg w-full" disabled={pending || (share ?? 0) > MAX_SHARE} onClick={go}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Pass it to {first(who.name)}
          </button>
          <p className="text-caption text-ink-muted">
            Nothing moves yet. {first(who.name)} says yes, then {them} agrees. Until then {first(who.name)} doesn&apos;t see {them}&apos;s name or number.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
      {onBack && (
        <button type="button" className="btn btn-ghost min-h-11 justify-self-start" onClick={onBack}>
          Back
        </button>
      )}
      {newOne && <MemberSheet onClose={() => setNewOne(false)} onSaved={(m) => (setNewOne(false), setAdded(m), setWho(m), router.refresh())} />}
    </>
  );
}

function Progress({ p, businessName, site, past, onPick }: { p: JobPass; businessName: string; site: string; past: boolean; onPick: () => void }) {
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const who = first(p.name);
  const them = first(p.firstName);
  const theirLink = jobUrl(site, p.token);
  const ask = waLink(p.phone, askPassMessage(businessName, p, theirLink));
  const askThem = waLink(p.customerPhone, askCustomerMessage(businessName, p, passUrl(p.viewToken)));
  const sent = (what: "ask" | "customer") => start(async () => (await passSentAction(p.id, what), router.refresh()));
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, then?: () => void) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: "Couldn't connect. Try again." }));
      if (!r.ok) return setError(r.error);
      router.refresh();
      then?.();
    });
  const keep = () => run(() => cancelPassAction(p.id), () => router.push("/app/bookings"));
  const settle = (done: boolean) => run(() => settlePassAction(p.id, done));

  const steps = [
    { text: `${who} says yes`, done: ["accepted", "customer", "refused", "moved"].includes(p.state) },
    { text: `${them} agrees`, done: p.state === "moved" },
    { text: `It's ${who}'s job`, done: p.state === "moved" },
  ];
  const main = "btn btn-primary btn-lg w-full";
  const wa = (href: string | null, label: string, cls: string, onClick?: () => void) =>
    href && (
      <a href={href} target="_blank" rel="noopener" onClick={onClick} className={cls}>
        <MessageCircle size={18} aria-hidden="true" /> {label}
      </a>
    );
  return (
    <>
      {p.state !== "declined" && p.state !== "refused" && (
        <ol className="grid gap-2 rounded-card border border-line bg-surface-raised px-4 py-3">
          {steps.map((s) => (
            <li key={s.text} className={`text-body flex items-center gap-2.5 ${s.done ? "font-semibold" : "text-ink-muted"}`}>
              <span className={`grid size-6 shrink-0 place-items-center rounded-pill ${s.done ? "bg-success-soft text-success" : "border border-line-strong"}`}>{s.done && <Check size={14} strokeWidth={3} aria-label="Done" />}</span>
              {s.text}
            </li>
          ))}
        </ol>
      )}

      <section className="grid gap-3">
        {p.state === "new" && (
          <>
            {wa(ask, `Ask ${who} on WhatsApp`, main, () => sent("ask"))}
            <p className="text-caption text-ink-muted">
              {who} sees the service, the day, the area and the money. Not {them}&apos;s name or number.
            </p>
          </>
        )}
        {p.state === "asked" && (
          <>
            <p className="text-body rounded-md bg-gold-soft px-4 py-3">Waiting for {who}. We&apos;ll tell you when they answer.</p>
            {wa(ask, "Ask again", "btn btn-secondary min-h-12 w-full", () => sent("ask"))}
          </>
        )}
        {p.state === "accepted" && (
          <>
            {wa(askThem, `Ask ${them} on WhatsApp`, main, () => sent("customer"))}
            <p className="text-caption text-ink-muted">
              {them} sees {who}&apos;s work and says yes or no. Same time, same price.
            </p>
          </>
        )}
        {p.state === "customer" && (
          <>
            <p className="text-body rounded-md bg-gold-soft px-4 py-3">Waiting for {them}. It&apos;s still your booking until {them} agrees.</p>
            {wa(askThem, `Ask ${them} again`, "btn btn-secondary min-h-12 w-full", () => sent("customer"))}
          </>
        )}
        {(p.state === "declined" || p.state === "refused") && (
          <>
            {p.state === "refused" && <p className="text-body">{them} said no to {who}. It&apos;s still on your calendar, and nothing has changed.</p>}
            <button type="button" className={p.state === "declined" ? main : "btn btn-secondary min-h-12 w-full"} onClick={onPick}>
              <UsersRound aria-hidden="true" /> Choose someone else
            </button>
            <button type="button" className={p.state === "refused" ? main : "btn btn-secondary min-h-12 w-full"} disabled={pending} onClick={keep}>
              {pending && <Loader2 className="animate-spin" aria-hidden="true" />} I&apos;ll do it myself
            </button>
          </>
        )}
        {p.state === "moved" && (
          <>
            <p className="text-body">
              It&apos;s off your calendar. {who} has {them}&apos;s number{p.onTikka ? " and it's on their Tikka calendar" : ""}.
            </p>
            {p.settledAt ? (
              <>
                {p.owedKobo !== 0 && (
                  <p className="text-body flex items-center gap-2 font-semibold text-success">
                    <Check size={20} aria-hidden="true" /> {p.owedKobo > 0 ? `You sent ${who} ${n(p.owedKobo)}. It's in your Money as spent.` : `${who} sent you ${n(-p.owedKobo)}. It's in your Money.`}
                  </p>
                )}
                {p.owedKobo > 0 && wa(waLink(p.phone, sentMessage(businessName, p, theirLink)), `Tell ${who}`, "btn btn-secondary min-h-12 w-full")}
              </>
            ) : p.owedKobo > 0 ? (
              <>
                <button type="button" className={main} disabled={pending} onClick={() => settle(true)}>
                  {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} I&apos;ve sent {who} {n(p.owedKobo)}
                </button>
                <p className="text-caption text-ink-muted">Send it from your own bank first. Tikka doesn&apos;t move the money.</p>
              </>
            ) : p.owedKobo < 0 ? (
              <>
                <button type="button" className={past ? main : "btn btn-secondary min-h-12 w-full"} disabled={pending} onClick={() => settle(true)}>
                  {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} {who} has sent me {n(-p.owedKobo)}
                </button>
                {past && wa(waLink(p.phone, askShareMessage(businessName, p)), `Remind ${who}`, "btn btn-secondary min-h-12 w-full")}
              </>
            ) : null}
            {!p.settledAt && wa(waLink(p.phone, movedToMessage(businessName, p, theirLink)), `Tell ${who} the job is theirs`, "btn btn-secondary min-h-12 w-full")}
          </>
        )}
      </section>

      {p.state !== "declined" && p.state !== "refused" && <Sums m={p} percent={p.percent} name={p.name} customer={them} moved={p.state === "moved"} />}

      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}

      {(["new", "asked", "accepted", "customer"].includes(p.state) || (p.state === "moved" && !!p.settledAt)) && (
        <div className="grid gap-2">
          <button type="button" className="text-caption inline-flex min-h-11 items-center gap-1 justify-self-start text-ink-muted" aria-expanded={more} onClick={() => setMore(!more)}>
            <ChevronDown size={14} className={more ? "rotate-180" : ""} aria-hidden="true" /> {more ? "Less" : "More"}
          </button>
          {more && (
            <div className="flex flex-wrap gap-2">
              {p.state === "moved" ? (
                <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" disabled={pending} onClick={() => settle(false)}>
                  Not sent yet, undo
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" onClick={onPick}>
                    Choose someone else
                  </button>
                  <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" disabled={pending} onClick={keep}>
                    I&apos;ll do it myself
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
