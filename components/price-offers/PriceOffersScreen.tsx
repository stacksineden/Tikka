"use client";

// Price offers (lib/price-offers.ts): each client's budget as one card with one main button. Every answer
// opens the owner's own WhatsApp with the reply written and saves as it goes.

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { answerPriceOfferAction, saveLastPricesAction, setBudgetsAction } from "@/app/app/price-offer-actions";
import { BudgetQuestion } from "./BudgetQuestion";
import { LastPriceInput } from "@/components/page/LastPriceField";
import { NairaInput, Sheet } from "@/components/today/Sheet";
import { naira } from "@/lib/format";
import { waLink } from "@/lib/leads";
import { lastPriceOf, lastPriceProblem, MIN_OFFER_NAIRA, OFFER_DAYS, offerDay, offerLink, offerReply, offerSections, offerService, type PriceOffer, type PriceOfferBook } from "@/lib/price-offers";

interface Service {
  name: string;
  prices: { option?: string; naira: number }[];
}
const money = (kobo: number) => naira(kobo / 100);
const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "https://usetikka.com").replace(/\/$/, "");

export function PriceOffersScreen({ business, slug, book, today, services }: { business: string; slug: string; book: PriceOfferBook; today: string; services: Service[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const [other, setOther] = useState<PriceOffer | null>(null);
  const [amount, setAmount] = useState(0);
  const { waiting, agreed, booked } = offerSections(book.offers, today);
  const until = new Date(Date.parse(`${today}T12:00:00Z`) + OFFER_DAYS * 86_400_000).toISOString().slice(0, 10);

  const reply = (o: PriceOffer, kobo: number | null, day = until) => waLink(o.phone ?? "", offerReply(o, { business, kobo, until: day, link: offerLink(site(), slug, o.token), page: `${site()}/${slug}` })) ?? undefined;
  function answer(o: PriceOffer, naira: number | null) {
    setError("");
    setSaid("");
    start(async () => {
      const r = await answerPriceOfferAction(o.id, naira);
      if (!r.ok) return setError(r.error);
      setOther(null);
      setSaid(naira === null ? `Saved. You said not this time to ${o.name}.` : `Saved. ${o.name} can book ${o.service} at ${money(naira * 100)} until ${offerDay(until)}.`);
      router.refresh();
    });
  }
  const choose = (on: boolean) =>
    start(async () => {
      setError("");
      const r = await setBudgetsAction(on);
      if (!r.ok) return setError(r.error);
      setSaid(on ? "Saved. Clients can now tell you their budget." : "Saved. Clients only see your prices.");
      router.refresh();
    });
  const last = (o: PriceOffer) => lastPriceOf(book.last, o.service, o.option);

  return (
    <>
      <div>
        <h1 className="text-heading">Price offers</h1>
        <p className="text-body mt-1 text-ink-muted">Clients who told you their budget. Say yes, or offer another price.</p>
      </div>

      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      <p role="status" className="text-body font-semibold empty:hidden">
        {said}
      </p>

      {book.on === null && <BudgetQuestion value={null} pending={pending} onPick={choose} />}
      {book.on === false && (
        <section className="rounded-card border border-line bg-surface-raised grid gap-3 p-4">
          <div>
            <h2 className="text-title text-[17px]">Your prices are fixed</h2>
            <p className="text-body mt-1 text-ink-muted">Clients can&apos;t send you a budget.</p>
          </div>
          <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => choose(true)}>
            Let clients tell me their budget
          </button>
        </section>
      )}

      {book.on && waiting.length === 0 && <p className="rounded-card border border-line bg-surface-raised p-4 text-body text-ink-muted">Nobody is waiting for your answer.</p>}
      {waiting.map((o) => (
        <section key={o.id} aria-label={`${o.name}'s budget`} className="rounded-card border border-line bg-surface-raised grid gap-3 p-4">
          <div>
            <h2 className="text-title">{o.name}</h2>
            <p className="text-body text-ink-muted">
              {offerService(o)}
              {o.day ? ` · ${offerDay(o.day)}` : ""}
            </p>
          </div>
          <dl className="grid gap-1 text-body">
            <Line label="Their budget" value={money(o.askedKobo)} strong />
            <Line label="Your price" value={money(o.listKobo)} />
            {last(o) !== undefined && <Line label="Your last price" value={money(last(o)!)} />}
          </dl>
          <a href={reply(o, o.askedKobo)} target="_blank" rel="noopener noreferrer" className="btn btn-lg w-full" onClick={() => answer(o, o.askedKobo / 100)}>
            Yes to {money(o.askedKobo)}
          </a>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => (setAmount((last(o) ?? 0) / 100), setOther(o))}>
              Another price
            </button>
            <a href={reply(o, null)} target="_blank" rel="noopener noreferrer" className="btn btn-secondary" onClick={() => answer(o, null)}>
              Not this time
            </a>
          </div>
          <p className="text-caption text-ink-muted">Each button opens WhatsApp with your reply written.</p>
        </section>
      ))}

      {agreed.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-title">You said yes, not booked yet</h2>
          <ul className="rounded-card border border-line bg-surface-raised divide-y divide-line px-4">
            {agreed.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <b className="block">{o.name}</b>
                  <span className="text-caption block text-ink-muted">
                    {offerService(o)} at {money(o.agreedKobo ?? 0)}, until {offerDay(o.until!)}
                  </span>
                  <button type="button" className="min-h-11 text-caption font-semibold text-brand underline underline-offset-4" onClick={() => (setAmount((o.agreedKobo ?? 0) / 100), setOther(o))}>
                    Change the price
                  </button>
                </span>
                <a href={reply(o, o.agreedKobo ?? 0, o.until)} target="_blank" rel="noopener noreferrer" className="btn btn-secondary shrink-0">
                  Send again
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {booked.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-title">Booked at an agreed price</h2>
          <ul className="rounded-card border border-line bg-surface-raised divide-y divide-line px-4">
            {booked.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <b className="block">{o.name}</b>
                  <span className="text-caption block text-ink-muted">
                    {offerService(o)}
                    {o.startsAt ? ` · ${offerDay(new Date(Date.parse(o.startsAt) + 3_600_000).toISOString().slice(0, 10))}` : ""}
                    {o.auto ? " · above your last price" : ""}
                  </span>
                </span>
                <b className="shrink-0 tabular-nums">{money(o.agreedKobo ?? 0)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {book.on && (
        <>
          <LastPrices services={services} last={book.last} />
          <button type="button" className="min-h-11 justify-self-start text-body font-semibold text-ink-muted underline underline-offset-4" disabled={pending} onClick={() => choose(false)}>
            Stop taking budgets
          </button>
        </>
      )}

      {other && (
        <Sheet title={`Your price for ${other.name}`} onClose={() => setOther(null)}>
          <p className="text-body text-ink-muted">
            {offerService(other)} is {money(other.listKobo)}. Their budget is {money(other.askedKobo)}.
          </p>
          <NairaInput id="other-price" label="Your price in naira" value={amount} onChange={setAmount} />
          {amount >= MIN_OFFER_NAIRA && amount * 100 <= other.listKobo ? (
            <a href={reply(other, amount * 100)} target="_blank" rel="noopener noreferrer" className="btn btn-lg w-full" onClick={() => answer(other, amount)}>
              Offer {naira(amount)}
            </a>
          ) : (
            <p className="text-caption text-ink-muted">
              Type an amount from {naira(MIN_OFFER_NAIRA)} to {money(other.listKobo)}.
            </p>
          )}
        </Sheet>
      )}
    </>
  );
}

function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className={`tabular-nums ${strong ? "text-title" : ""}`}>{value}</dd>
    </div>
  );
}

function LastPrices({ services, last }: { services: Service[]; last: PriceOfferBook["last"] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState<Record<string, number | undefined>>({});
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const key = (s: string, o?: string) => `${s}|${o ?? ""}`;
  const valueOf = (s: string, o?: string) => (key(s, o) in typed ? typed[key(s, o)] : (lastPriceOf(last, s, o) ?? 0) / 100 || undefined);
  const changed = services.filter((s) => s.prices.some((p) => key(s.name, p.option) in typed));

  function save() {
    const list: { service: string; prices: { option?: string; naira: number }[] }[] = [];
    for (const s of changed) {
      const prices = [];
      for (const p of s.prices) {
        const n = valueOf(s.name, p.option);
        if (!n) continue;
        const bad = lastPriceProblem(n, p.naira);
        if (bad) return setNote({ text: `${s.name}: ${bad}`, bad: true });
        prices.push({ option: p.option, naira: n });
      }
      list.push({ service: s.name, prices });
    }
    start(async () => {
      const r = await saveLastPricesAction(list);
      setNote(r.ok ? { text: "Last prices saved." } : { text: r.error, bad: true });
      if (r.ok) setTyped({});
      router.refresh();
    });
  }
  if (!services.length) return <p className="rounded-card border border-line bg-surface-raised p-4 text-body text-ink-muted">Add a service with a price on Your page first. Clients can only give a budget for services they can book online.</p>;
  return (
    <section className="rounded-card border border-line bg-surface-raised grid gap-1 p-4">
        <details className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-body font-semibold">
            <span>
              <span className="block">Let Tikka say yes for you</span>
              <span className="text-caption block font-normal text-ink-muted">Set your last price. You can skip this.</span>
            </span>
            <ChevronDown size={20} className="transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="grid gap-4 pb-1">
            <p className="text-caption text-ink-muted">The lowest you&apos;d take. Only you see it. When a budget is this or more, Tikka says yes for you. Below it, or with none set, it comes to you.</p>
            {services.map((s) => (
              <div key={s.name} className="grid gap-1.5">
                <b>{s.name}</b>
                {s.prices.map((p) => (
                  <LastPriceInput key={p.option ?? ""} name={s.name} label={p.option ?? "Your price"} listNaira={p.naira} value={valueOf(s.name, p.option)} onChange={(n) => (setNote(null), setTyped({ ...typed, [key(s.name, p.option)]: n }))} />
                ))}
              </div>
            ))}
            {changed.length > 0 && (
              <button type="button" className="btn btn-lg w-full" disabled={pending} onClick={save}>
                Save last prices
              </button>
            )}
          </div>
        </details>
      {note && (
        <p role={note.bad ? "alert" : "status"} className={`text-caption font-semibold ${note.bad ? "text-danger" : ""}`}>
          {note.text}
        </p>
      )}
    </section>
  );
}
