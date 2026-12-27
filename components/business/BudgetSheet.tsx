"use client";

// "Working with a budget?" (27 Dec 2026, lib/price-offers.ts): she types what she can pay. At or above the
// owner's last price she's told yes and goes straight to picking a time at her price (BookingFlow hears
// "tikka:offer"); otherwise she leaves her name, number and day, and the owner answers on WhatsApp. It
// never says there's a last price, or that she's under it.

import { Check, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { todayKey } from "@/lib/bookings";
import { OFFER_PROBLEM, offerDay, type FlowOffer } from "@/lib/price-offers";
import type { SheetTheme } from "@/lib/sheet-theme";

export interface BudgetService {
  id: string;
  name: string;
  /** One price, or one per option. */
  prices: { option?: string; at?: number; naira: number }[];
}

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
type Step = "amount" | "yes" | "enough" | "who" | "sent" | "told" | "ended";

export function BudgetSheet({ slug, business, services, theme, whatsapp, ended = false }: { slug: string; business: string; services: BudgetService[]; theme: SheetTheme; whatsapp: string | null; ended?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [svc, setSvc] = useState<BudgetService | null>(null);
  const [option, setOption] = useState<string | undefined>();
  const [step, setStep] = useState<Step>(ended ? "ended" : "amount");
  const [amount, setAmount] = useState("");
  const [token, setToken] = useState("");
  const [offer, setOffer] = useState<FlowOffer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (ended) ref.current?.showModal();
  }, [ended]);
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const el = (e.target as Element | null)?.closest<HTMLElement>("[data-budget]");
      const s = el && services.find((x) => x.name === el.dataset.budget);
      if (!el || !s) return;
      e.preventDefault();
      setSvc(s);
      setOption(s.prices.length === 1 ? s.prices[0].option : el.dataset.budgetOption);
      setStep("amount");
      setAmount("");
      setError("");
      if (!ref.current?.open) ref.current?.showModal();
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [services]);

  const price = svc?.prices.find((p) => p.option === option);
  const typed = Number(amount.replace(/\D/g, "")) || 0;
  const close = () => ref.current?.close();

  async function post(body: object): Promise<Record<string, unknown>> {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/price-offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return ((await res.json().catch(() => null)) as Record<string, unknown> | null) ?? { kind: "error" };
    } catch {
      return { kind: "error" };
    } finally {
      setBusy(false);
    }
  }
  async function ask() {
    if (!svc || !price) return;
    if (typed < 1) return setError(OFFER_PROBLEM.low);
    const r = await post({ slug, service: svc.name, option, naira: typed });
    if (r.kind === "yes") {
      setOffer({ token: String(r.token), serviceId: svc.id, option: price.at, naira: Number(r.naira), until: String(r.until) });
      return setStep("yes");
    }
    if (r.kind === "ask") return setToken(String(r.token)), setStep("who");
    if (r.kind === "enough" || r.kind === "told") return setStep(r.kind);
    setError(OFFER_PROBLEM[String(r.kind)] ?? OFFER_PROBLEM.error);
  }
  async function send() {
    if (name.trim().length < 2) return setError(OFFER_PROBLEM.bad_name);
    if (phone.replace(/\D/g, "").length < 10) return setError(OFFER_PROBLEM.bad_phone);
    const r = await post({ token, name, phone, day: day || undefined });
    if (r.kind === "sent" || r.kind === "told") return setStep(r.kind);
    setError(OFFER_PROBLEM[String(r.kind)] ?? OFFER_PROBLEM.error);
  }
  function pickTime() {
    close();
    if (offer) window.dispatchEvent(new CustomEvent("tikka:offer", { detail: offer }));
  }
  /** The price covers it: book the usual way. */
  function bookIt() {
    close();
    if (svc) window.dispatchEvent(new CustomEvent("tikka:book", { detail: svc.id }));
  }

  const btn = "btn btn-lg w-full rounded-pill bg-(--bf-acc) text-(--bf-on-acc) hover:bg-(--bf-acc)";
  const quiet = "btn btn-lg w-full rounded-pill border border-line-strong bg-surface-raised text-ink hover:bg-surface-sunken";
  const message = whatsapp && (
    <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={quiet}>
      Message {business}
    </a>
  );
  const head = (title: string, words?: string) => (
    <div className="grid gap-1.5">
      {svc && step !== "ended" && (
        <span className="text-caption font-semibold tracking-[0.08em] uppercase" style={{ color: "var(--bf-acc)" }}>
          {svc.name}
          {option ? `, ${option}` : ""}
        </span>
      )}
      <h2 className="biz-serif text-[28px] leading-[1.1]">{title}</h2>
      {words && <p className="text-body-lg text-ink-muted">{words}</p>}
    </div>
  );

  return (
    <dialog ref={ref} aria-label="Your budget" data-theme={theme.tone} style={theme.vars as React.CSSProperties} className="sheet m-0 mt-auto w-full max-w-none bg-transparent p-0 text-ink sm:mx-auto sm:max-w-[480px]" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="grid max-h-[92dvh] auto-rows-max grid-cols-[minmax(0,1fr)] gap-5 overflow-y-auto rounded-t-[24px] bg-surface px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
        <button type="button" onClick={close} aria-label="Close" className="-mr-2 -mb-6 grid size-11 place-items-center justify-self-end rounded-pill">
          <X size={22} aria-hidden="true" />
        </button>

        {step === "amount" && svc && !price && (
          <>
            {head("Which one would you like?")}
            <div className="grid gap-2.5">
              {svc.prices.map((p) => (
                <button key={p.option} type="button" onClick={() => setOption(p.option)} className="flex min-h-14 items-center justify-between gap-3 rounded-card border-2 border-line bg-surface-raised px-4 text-left">
                  <b>{p.option}</b>
                  <span className="text-code font-bold">{naira(p.naira)}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {step === "amount" && price && (
          <>
            {head("What's your budget?", `It's ${naira(price.naira)}. Tell us what you'd like to pay.`)}
            <label className="flex h-16 items-center rounded-card border-2 border-line-strong bg-surface-raised px-4 text-[26px] font-bold focus-within:border-(--bf-acc)">
              <span aria-hidden="true">₦</span>
              <input
                aria-label="Your budget in naira"
                inputMode="numeric"
                enterKeyHint="send"
                className="h-full w-0 min-w-0 flex-1 bg-transparent pl-1 outline-none"
                value={typed ? typed.toLocaleString("en-NG") : ""}
                onChange={(e) => (setError(""), setAmount(e.target.value.slice(0, 11)))}
                onKeyDown={(e) => e.key === "Enter" && void ask()}
              />
            </label>
          </>
        )}
        {step === "yes" && offer && (
          <>
            <Tick />
            {head(`Yes! ${naira(offer.naira)} works.`, `This price is yours until ${offerDay(offer.until)}.`)}
            <button type="button" className={btn} onClick={pickTime}>
              Pick your time
            </button>
          </>
        )}
        {step === "enough" && price && (
          <>
            <Tick />
            {head("Your budget covers it.", `It's ${naira(price.naira)}. Pick a time that suits you.`)}
            <button type="button" className={btn} onClick={bookIt}>
              Pick your time
            </button>
          </>
        )}
        {step === "who" && (
          <>
            {head(`Thanks! Where should ${business} reply?`, "They'll answer you on WhatsApp.")}
            <Field id="po-name" label="Your name">
              <input id="po-name" className="input h-13 text-[17px]" value={name} onChange={(e) => (setError(""), setName(e.target.value))} placeholder="e.g. Chiamaka" autoComplete="name" maxLength={30} />
            </Field>
            <Field id="po-phone" label="WhatsApp number">
              <input id="po-phone" className="input h-13 text-[17px]" value={phone} onChange={(e) => (setError(""), setPhone(e.target.value))} placeholder="0803 000 0000" inputMode="tel" autoComplete="tel-national" />
            </Field>
            <Field id="po-day" label="When do you need it?" note="You can skip this">
              <input id="po-day" type="date" className="input h-13 text-[17px]" value={day} min={todayKey(new Date())} onChange={(e) => setDay(e.target.value)} />
            </Field>
          </>
        )}
        {step === "sent" && (
          <>
            <Tick />
            {head(`${business} has your budget.`, "They'll reply on WhatsApp, to the number you gave.")}
            <button type="button" className={btn} onClick={close}>
              Done
            </button>
          </>
        )}
        {step === "told" && (
          <>
            {head(`You've told ${business} your budget.`, "They'll reply on WhatsApp. Want to talk now?")}
            {message}
          </>
        )}
        {step === "ended" && (
          <>
            {head("This price has ended.", `Message ${business} if you'd still like it.`)}
            {message}
          </>
        )}

        {error && (
          <p role="alert" className="text-body text-danger">
            {error}
          </p>
        )}
        {(step === "who" || (step === "amount" && price)) && (
          <button type="button" className={btn} disabled={busy} onClick={step === "who" ? send : ask}>
            {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
            {step === "who" ? `Send to ${business}` : "Send my budget"}
          </button>
        )}
      </div>
    </dialog>
  );
}

function Tick() {
  return (
    <span className="grid size-14 place-items-center rounded-pill bg-(--bf-acc) text-(--bf-on-acc)">
      <Check size={28} aria-hidden="true" />
    </span>
  );
}

function Field({ id, label, note, children }: { id: string; label: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-label mb-1.5 block">
        {label} {note && <span className="font-normal text-ink-muted">{note}</span>}
      </label>
      {children}
    </div>
  );
}
