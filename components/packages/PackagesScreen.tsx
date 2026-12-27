"use client";

// Packages (lib/packages.ts), kept simple: what you sell (one button, Sell it), then the customers who
// have one (one button each: Use a visit, Send the link, or Check payments). Everything else sits
// behind More. Messages go from the owner's own WhatsApp.

import { ChevronDown, Clock, Eye, EyeOff, Loader2, MessageCircle, Pencil, Plus, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelSoldPackageAction, extendPackageAction, removePackageAction, undoPackageVisitAction, countPackageVisitAction, showPackageAction } from "@/app/app/package-actions";
import type { KnownCustomer } from "@/components/clients/OneName";
import { Sheet } from "@/components/today/Sheet";
import { formatPhone } from "@/lib/clients";
import { naira } from "@/lib/format";
import { waLink } from "@/lib/ledger";
import { lastDayFrom, longDay, monthsWord, packageLeftMessage, packageOfferMessage, packageSaving, packageService, soldState, visitsLeft, visitsOwed, visitsWord, type PackageOffer, type SoldPackage } from "@/lib/packages";
import { PackageForm, type PackageChoice } from "./PackageForm";
import { SellSheet } from "./SellSheet";
import { VisitDots } from "./VisitDots";

const SMALL = "btn btn-secondary min-h-11 rounded-pill px-4 text-sm";
const MORE = "text-label inline-flex min-h-11 items-center gap-1 justify-self-start text-ink-muted";

export function PackagesScreen({ offers, sold, choices, customers, businessName, site, today, plus, needsId }: {
  offers: PackageOffer[];
  sold: SoldPackage[];
  choices: PackageChoice[];
  customers: KnownCustomer[];
  businessName: string;
  site: string;
  today: string;
  plus: boolean;
  needsId: boolean;
}) {
  const [form, setForm] = useState<{ offer?: PackageOffer } | null>(null);
  const [selling, setSelling] = useState<PackageOffer | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [said, setSaid] = useState("");
  const state = (s: SoldPackage) => soldState(s, today);
  const has = sold.filter((s) => state(s) === "active").sort((a, b) => (a.lastDay ?? "").localeCompare(b.lastDay ?? ""));
  const waiting = sold.filter((s) => state(s) === "waiting" || state(s) === "says_paid");
  const ended = sold.filter((s) => state(s) === "ended");
  const done = sold.filter((s) => state(s) === "used_up");
  const owed = visitsOwed(sold, today);
  const row = (s: SoldPackage) => <SoldRow key={s.id} s={s} today={today} businessName={businessName} site={site} onSaid={setSaid} />;

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-heading">Prepaid visits</h1>
        <p className="text-body text-ink-muted">They pay once for many visits, and keep coming back to you.</p>
      </div>

      {said && (
        <p role="status" className="text-body rounded-md bg-surface-sunken px-4 py-3">
          {said}
        </p>
      )}

      {needsId && plus && (
        <Link href="/app/settings/get-paid" className="text-body rounded-md bg-gold-soft px-4 py-3">
          You can sell prepaid visits once Tikka approves your ID. <b className="text-brand">Open Get paid</b>
        </Link>
      )}

      {!plus && (
        <Link href="/app/plus" className="text-body rounded-md border border-line bg-surface-raised px-4 py-3">
          Prepaid visits you&apos;ve sold keep working. Making and selling more is part of Tikka Plus. <b className="text-brand">See Tikka Plus</b>
        </Link>
      )}

      {owed.visits > 0 && (
        <section aria-label="Visits still to give" className="rounded-card border border-line bg-surface-raised px-4 py-4">
          <b className="block text-[26px] leading-tight">{visitsWord(owed.visits)} still to give</b>
          <p className="text-body text-ink-muted">
            Worth {naira(owed.kobo / 100)}, already paid by {owed.people === 1 ? "1 client" : `${owed.people} clients`}.
          </p>
        </section>
      )}

      {plus && (
        <section className="grid gap-2" aria-labelledby="pk-sell">
          <h2 id="pk-sell" className="text-[19px] font-bold">
            What you sell
          </h2>
          {offers.length > 0 && (
            <ul className="grid gap-2">
              {offers.map((o) => (
                <OfferRow key={o.id} o={o} canSell={!needsId} onSell={() => setSelling(o)} onChange={() => setForm({ offer: o })} />
              ))}
            </ul>
          )}
          {offers.length === 0 && choices[0] && (
            <p className="text-body rounded-card border border-line bg-surface-raised px-4 py-4 text-ink-muted">
              For example: 5 visits for {packageService(choices[0])} at one price, a little less than paying each time. They pay today and use them over 6 months.
            </p>
          )}
          {choices.length ? (
            <button type="button" className={`btn btn-lg w-full rounded-pill ${offers.length ? "btn-secondary" : ""}`} onClick={() => setForm({})}>
              <Plus size={20} aria-hidden="true" /> Set up prepaid visits
            </button>
          ) : (
            <Link href="/app/page#page-services" className="btn btn-lg w-full rounded-pill">
              Add a service with a price first
            </Link>
          )}
        </section>
      )}

      {waiting.length > 0 && (
        <section className="grid gap-2" aria-labelledby="pk-wait">
          <h2 id="pk-wait" className="text-[19px] font-bold">
            Not paid yet <span className="text-ink-muted">· {waiting.length}</span>
          </h2>
          <ul className="grid gap-2">{waiting.map(row)}</ul>
        </section>
      )}
      {has.length > 0 && (
        <section className="grid gap-2" aria-labelledby="pk-has">
          <h2 id="pk-has" className="text-[19px] font-bold">
            Clients with prepaid visits <span className="text-ink-muted">· {has.length}</span>
          </h2>
          <ul className="grid gap-2">{has.map(row)}</ul>
        </section>
      )}
      {ended.length > 0 && (
        <section className="grid gap-2" aria-labelledby="pk-end">
          <h2 id="pk-end" className="text-[19px] font-bold">
            Time ran out <span className="text-ink-muted">· {ended.length}</span>
          </h2>
          <ul className="grid gap-2">{ended.map(row)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section className="grid gap-2">
          <button type="button" className={MORE} onClick={() => setShowDone((x) => !x)} aria-expanded={showDone}>
            <ChevronDown size={16} className={showDone ? "rotate-180" : ""} aria-hidden="true" /> All visits used · {done.length}
          </button>
          {showDone && <ul className="grid gap-2">{done.slice(0, 30).map(row)}</ul>}
        </section>
      )}

      {form && <PackageForm offer={form.offer} choices={choices} onClose={() => setForm(null)} onSaved={() => (setForm(null), setSaid(form.offer ? "Saved. Visits you've already sold don't change." : "Your prepaid visits are ready. Clients can buy them on your page, or tap Sell it to send them to someone."))} />}
      {selling && <SellSheet offer={selling} customers={customers} businessName={businessName} onClose={() => setSelling(null)} />}
    </>
  );
}

function OfferRow({ o, canSell, onSell, onChange }: { o: PackageOffer; canSell: boolean; onSell: () => void; onChange: () => void }) {
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const { usualKobo, savedKobo } = packageSaving(o);
  const remove = () =>
    start(async () => {
      const r = await removePackageAction(o.id).catch(() => null);
      if (!r?.ok) return setError(r?.error ?? "That didn't work. Try again.");
      router.refresh();
    });
  const show = () =>
    start(async () => {
      const r = await showPackageAction(o.id, !o.onPage).catch(() => null);
      if (!r?.ok) return setError(r?.error ?? "That didn't work. Try again.");
      setMore(false);
      router.refresh();
    });
  return (
    <li className="grid gap-2 rounded-card border border-line bg-surface-raised px-4 py-3">
      <div>
        <b className="block text-[17px] [overflow-wrap:anywhere]">
          {visitsWord(o.visits)} · {packageService(o)}
        </b>
        <span className="text-body block">
          <b>{naira(o.priceKobo / 100)}</b>
          {savedKobo > 0 && <span className="text-ink-muted"> instead of {naira(usualKobo / 100)}</span>}
        </span>
        <span className="text-caption block text-ink-muted">They have {monthsWord(o.months)} to use it{canSell && o.eachKobo !== null ? (o.onPage ? " · on your page" : " · hidden from your page") : ""}</span>
      </div>
      {o.eachKobo === null ? (
        <p className="text-caption rounded-md bg-gold-soft px-3 py-2">This service or its price isn&apos;t on your page any more. Tap More, then Change.</p>
      ) : (
        canSell && (
          <button type="button" className="btn min-h-12 w-full rounded-pill" onClick={onSell}>
            Sell it
          </button>
        )
      )}
      <button type="button" className={MORE} onClick={() => setMore((m) => !m)} aria-expanded={more}>
        <ChevronDown size={16} className={more ? "rotate-180" : ""} aria-hidden="true" /> More
      </button>
      {more && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={SMALL} onClick={onChange}>
            <Pencil size={16} aria-hidden="true" /> Change
          </button>
          <button type="button" className={SMALL} disabled={pending} onClick={show}>
            {o.onPage ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />} {o.onPage ? "Hide from your page" : "Show on your page"}
          </button>
          <button type="button" className={`${SMALL} text-danger`} disabled={pending} onClick={remove}>
            {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <X size={16} aria-hidden="true" />} Stop selling it
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-caption text-danger">{error}</p>}
    </li>
  );
}

const STATE: Record<ReturnType<typeof soldState>, string> = {
  waiting: "Waiting for them to pay",
  says_paid: "Says they've sent the money",
  active: "",
  used_up: "All visits used",
  ended: "Time ran out",
  cancelled: "Cancelled",
};

function SoldRow({ s, today, businessName, site, onSaid }: { s: SoldPackage; today: string; businessName: string; site: string; onSaid: (m: string) => void }) {
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [time, setTime] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const st = soldState(s, today);
  const left = visitsLeft(s);
  const first = s.name.split(" ")[0];
  const url = `${site}/pk/${s.token}`;
  const send = waLink(s.phone, st === "waiting" ? packageOfferMessage(businessName, s.name, s, url) : packageLeftMessage(businessName, s, url));
  const run = (fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>, message: string) =>
    start(async () => {
      setError("");
      const r = await fn().catch(() => ({ ok: false as const, error: "That didn't work. Try again." }));
      if (!r.ok) return setError(r.error);
      onSaid(r.message ?? message);
      setMore(false);
      router.refresh();
    });

  return (
    <li className="grid gap-2 rounded-card border border-line bg-surface-raised px-4 py-3">
      <div className="grid gap-1">
        <b className="text-[17px] [overflow-wrap:anywhere]">{s.name}</b>
        <span className="text-caption text-ink-muted">
          {visitsWord(s.visits)} · {packageService(s)} · {naira(s.priceKobo / 100)}
        </span>
        {s.startedAt ? (
          <>
            <VisitDots visits={s.visits} used={s.uses.length} />
            <span className="text-body font-semibold">
              {st === "used_up" ? STATE.used_up : `${left} of ${s.visits} left`}
              {st !== "used_up" && s.lastDay && <span className={`font-normal ${st === "ended" ? "text-danger" : "text-ink-muted"}`}> · {st === "ended" ? "ended" : "use by"} {longDay(s.lastDay)}</span>}
            </span>
          </>
        ) : (
          <span className={`text-body font-semibold ${st === "says_paid" ? "text-brand" : "text-ink-muted"}`}>{st === "waiting" && s.boughtOnline ? "Picked it on your page, not paid yet" : STATE[st]}</span>
        )}
      </div>

      {st === "active" && (
        <button type="button" className="btn min-h-12 w-full rounded-pill" disabled={pending} onClick={() => run(() => countPackageVisitAction(s.id, { name: s.name, phone: s.phone }), "Used.")}>
          {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />} {first} is here, use a visit
        </button>
      )}
      {st === "waiting" && send && (
        <a href={send} target="_blank" rel="noopener noreferrer" className="btn min-h-12 w-full rounded-pill">
          <MessageCircle size={18} aria-hidden="true" /> Send {first} the link
        </a>
      )}
      {st === "says_paid" && (
        <Link href="/app/check-payments" className="btn min-h-12 w-full rounded-pill">
          Check payment
        </Link>
      )}
      {st === "ended" && (
        <button type="button" className="btn min-h-12 w-full rounded-pill" onClick={() => setTime(true)}>
          <Clock size={18} aria-hidden="true" /> Give more time
        </button>
      )}

      <button type="button" className={MORE} onClick={() => setMore((m) => !m)} aria-expanded={more}>
        <ChevronDown size={16} className={more ? "rotate-180" : ""} aria-hidden="true" /> More
      </button>
      {more && (
        <div className="grid gap-3">
          <span className="text-caption text-ink-muted">
            {formatPhone(s.phone)}
            {s.startedAt ? ` · paid ${longDay(new Date(Date.parse(s.startedAt) + 3_600_000).toISOString().slice(0, 10))}` : ""}
          </span>
          {s.uses.length > 0 && (
            <ul className="grid gap-1">
              {s.uses.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3">
                  <span className="text-body">
                    {longDay(u.day)}
                    {u.missed && <span className="text-ink-muted"> · didn&apos;t come</span>}
                  </span>
                  <button type="button" className="text-label inline-flex min-h-11 items-center gap-1 px-2 text-brand" disabled={pending} onClick={() => run(() => undoPackageVisitAction(u.id), `Done. ${first} has that visit back.`)}>
                    <Undo2 size={16} aria-hidden="true" /> Give it back
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {(st === "active" || st === "ended") && send && (
              <a href={send} target="_blank" rel="noopener noreferrer" className={SMALL}>
                <MessageCircle size={16} aria-hidden="true" /> Send {first} their prepaid visits
              </a>
            )}
            {st === "active" && (
              <button type="button" className={SMALL} onClick={() => setTime(true)}>
                <Clock size={16} aria-hidden="true" /> Give more time
              </button>
            )}
            {(st === "waiting" || (s.byHand && s.startedAt && !s.uses.length)) && (
              <button type="button" className={`${SMALL} text-danger`} disabled={pending} onClick={() => run(() => cancelSoldPackageAction(s.id), st === "waiting" ? `Cancelled. ${first}'s link doesn't work any more.` : "Removed, and its money with it.")}>
                <X size={16} aria-hidden="true" /> {st === "waiting" ? "Cancel it" : "Added by mistake? Remove it"}
              </button>
            )}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-body text-danger">{error}</p>}
      {time && <TimeSheet s={s} today={today} onClose={() => setTime(false)} onSaved={(d) => (setTime(false), onSaid(`Done. ${first} can use their visits until ${longDay(d)}.`), router.refresh())} />}
    </li>
  );
}

/** "Give more time": a new last day, one month on to start with. Never shown to customers. */
function TimeSheet({ s, today, onClose, onSaved }: { s: SoldPackage; today: string; onClose: () => void; onSaved: (day: string) => void }) {
  const from = s.lastDay && s.lastDay > today ? s.lastDay : today;
  const [day, setDay] = useState(lastDayFrom(from, 1));
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const first = s.name.split(" ")[0];
  return (
    <Sheet title="Give more time" onClose={onClose}>
      <p className="text-body">
        {first} has {visitsWord(visitsLeft(s))} left. Until when can they use {visitsLeft(s) === 1 ? "it" : "them"}?
      </p>
      <input type="date" aria-label="The new last day" className="input h-13" value={day} min={from} max={lastDayFrom(today, 12)} onChange={(e) => (setDay(e.target.value), setError(""))} />
      {error && <p role="alert" className="text-body text-danger">{error}</p>}
      <button
        type="button"
        className="btn btn-lg w-full rounded-pill"
        disabled={pending || !day}
        onClick={() =>
          start(async () => {
            const r = await extendPackageAction(s.id, day).catch(() => null);
            if (!r?.ok) return setError(r?.error ?? "That didn't work. Try again.");
            onSaved(day);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Until {day ? longDay(day) : "…"}
      </button>
    </Sheet>
  );
}
