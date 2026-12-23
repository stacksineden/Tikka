"use client";

// Get a quote (19 Dec 2026): on the business page, a service the owner prices by quote opens this
// sheet instead of booking. The bride says who she is, the day (or not sure yet), where, how many
// people and anything else; it lands in the owner's Quotes (/api/quote/request) and they send a
// price on WhatsApp. Opens from every [data-quote] link; the link itself asks on WhatsApp, so it
// works before the script loads. It wears the page's colours, like the booking sheet.

import { ArrowLeft, Check, Loader2, Minus, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QUOTE_REQUEST_PROBLEM_TEXT, REQUEST_LIMITS, requestProblem, watToday, type QuoteRequestProblem } from "@/lib/quote-requests";
import type { SheetTheme } from "@/lib/sheet-theme";

export interface QuoteService {
  name: string;
  /** Ask how many people (per person, or a whole-day event). */
  people: boolean;
  description?: string;
}

export function QuoteRequestSheet({
  slug,
  business,
  services,
  theme,
  whatsapp,
  placeHint,
}: {
  slug: string;
  business: string;
  services: QuoteService[];
  theme: SheetTheme;
  /** The business's WhatsApp link for "Message them now", if it has a number. */
  whatsapp: string | null;
  /** "e.g. Lekki, or the venue". */
  placeHint: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [svc, setSvc] = useState<QuoteService | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [day, setDay] = useState("");
  const [unsure, setUnsure] = useState(false);
  const [where, setWhere] = useState("");
  const [people, setPeople] = useState(1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>("[data-quote]");
      if (!el) return;
      e.preventDefault();
      const chosen = services.find((s) => s.name === el.dataset.quoteName) ?? (services.length === 1 ? services[0] : null);
      setSvc(chosen);
      setSent(false);
      setError("");
      setPeople(1);
      if (!ref.current?.open) ref.current?.showModal();
    }
    // Picked from the booking sheet's list of services (BookingFlow).
    function onPicked(e: Event) {
      const chosen = services.find((s) => s.name === (e as CustomEvent<string>).detail);
      if (!chosen) return;
      setSvc(chosen);
      setSent(false);
      setError("");
      setPeople(1);
      if (!ref.current?.open) ref.current?.showModal();
    }
    document.addEventListener("click", onClick);
    window.addEventListener("tikka:quote", onPicked);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("tikka:quote", onPicked);
    };
  }, [services]);

  function close() {
    ref.current?.close();
  }

  async function send() {
    if (!svc) return;
    const input = { service: svc.name, firstName: name, phone, day: unsure ? undefined : day || undefined, place: where, people: svc.people ? people : undefined, note };
    if (!unsure && !day) return setError("Pick the day, or tick Not sure yet.");
    const problem = requestProblem(input, new Date());
    if (problem) return setError(QUOTE_REQUEST_PROBLEM_TEXT[problem]);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/quote/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, ...input }) });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; reason?: QuoteRequestProblem | "slow_down" } | null;
      if (data?.ok) setSent(true);
      else setError(QUOTE_REQUEST_PROBLEM_TEXT[data?.reason ?? "error"] ?? QUOTE_REQUEST_PROBLEM_TEXT.error);
    } catch {
      setError(QUOTE_REQUEST_PROBLEM_TEXT.error);
    } finally {
      setBusy(false);
    }
  }

  const btn = "btn btn-lg w-full rounded-pill bg-(--bf-acc) text-(--bf-on-acc) hover:bg-(--bf-acc)";

  return (
    <dialog ref={ref} aria-label="Get a quote" data-theme={theme.tone} style={theme.vars as React.CSSProperties} className="sheet m-0 mt-auto h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-ink sm:mx-auto sm:max-w-[480px]">
      <div className="flex h-full flex-col bg-surface text-ink">
        <div className="flex items-center gap-2 border-b border-line px-2 py-2">
          {svc && services.length > 1 && !sent ? (
            <button type="button" onClick={() => setSvc(null)} aria-label="Back" className="grid size-11 place-items-center rounded-pill">
              <ArrowLeft size={22} aria-hidden="true" />
            </button>
          ) : (
            <span className="size-11" />
          )}
          <b className="flex-1 text-center">Get a quote</b>
          <button type="button" onClick={close} aria-label="Close" className="grid size-11 place-items-center rounded-pill">
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="grid flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto px-4 pt-5 pb-6">
          {sent && svc ? (
            <div className="grid gap-4 pt-6 text-center">
              <span className="mx-auto grid size-16 place-items-center rounded-pill bg-(--bf-acc) text-(--bf-on-acc)">
                <Check size={30} aria-hidden="true" />
              </span>
              <h2 className="biz-serif text-[28px] leading-[1.1]">Sent to {business}</h2>
              <p className="text-body-lg text-ink-muted">They&apos;ll send your price for {svc.name} on WhatsApp, to the number you gave.</p>
              {whatsapp && (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-lg w-full rounded-pill border border-line-strong bg-surface-raised text-ink hover:bg-surface-sunken">
                  Message them now
                </a>
              )}
              <button type="button" className={btn} onClick={close}>
                Done
              </button>
            </div>
          ) : !svc ? (
            <div className="grid gap-3">
              <h2 className="biz-serif text-[28px] leading-[1.1]">What would you like a price for?</h2>
              {services.map((s) => (
                <button key={s.name} type="button" onClick={() => setSvc(s)} className="flex min-h-15 w-full flex-col justify-center rounded-card border-2 border-line bg-surface-raised px-4 py-3 text-left">
                  <b>{s.name}</b>
                  {s.description && <span className="text-caption line-clamp-2 text-ink-muted">{s.description}</span>}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="grid gap-1">
                <span className="text-caption font-semibold tracking-[0.08em] uppercase" style={{ color: "var(--bf-acc)" }}>
                  {svc.name}
                </span>
                <h2 className="biz-serif text-[28px] leading-[1.1]">Tell {business} about your day</h2>
                <p className="text-body text-ink-muted">They&apos;ll send your price on WhatsApp. Nothing to pay now.</p>
              </div>

              <Field id="qr-name" label="Your name">
                <input id="qr-name" className="input h-13 text-[17px]" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chiamaka" autoComplete="name" maxLength={REQUEST_LIMITS.name} />
              </Field>
              <Field id="qr-phone" label="WhatsApp number">
                <input id="qr-phone" className="input h-13 text-[17px]" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 000 0000" inputMode="tel" autoComplete="tel-national" />
              </Field>
              <Field id="qr-day" label="When is it?">
                <input id="qr-day" type="date" className="input h-13 text-[17px] disabled:opacity-50" value={unsure ? "" : day} min={watToday(new Date())} disabled={unsure} onChange={(e) => setDay(e.target.value)} />
                <label className="mt-2 flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-5 accent-(--bf-acc)" checked={unsure} onChange={(e) => setUnsure(e.target.checked)} />
                  Not sure yet
                </label>
              </Field>
              <Field id="qr-where" label="Where is it?">
                <input id="qr-where" className="input h-13 text-[17px]" value={where} onChange={(e) => setWhere(e.target.value)} placeholder={placeHint} maxLength={REQUEST_LIMITS.place} />
              </Field>
              {svc.people && (
                <div>
                  <span className="text-label mb-1.5 block">How many people?</span>
                  <div className="flex items-center gap-4">
                    <button type="button" aria-label="One fewer" disabled={people <= 1} onClick={() => setPeople((n) => Math.max(1, n - 1))} className="grid size-12 place-items-center rounded-pill border border-line-strong bg-surface-raised disabled:opacity-40">
                      <Minus size={20} aria-hidden="true" />
                    </button>
                    <b className="text-code min-w-8 text-center text-[22px]" aria-live="polite">
                      {people}
                    </b>
                    <button type="button" aria-label="One more" disabled={people >= REQUEST_LIMITS.people} onClick={() => setPeople((n) => Math.min(REQUEST_LIMITS.people, n + 1))} className="grid size-12 place-items-center rounded-pill border border-line-strong bg-surface-raised disabled:opacity-40">
                      <Plus size={20} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
              <Field id="qr-note" label="Anything else? (optional)">
                <textarea id="qr-note" className="input h-auto min-h-21 py-3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Mum and 2 bridesmaids, ready by 7am" maxLength={REQUEST_LIMITS.note} />
              </Field>

              {error && (
                <p role="alert" className="text-body text-danger">
                  {error}
                </p>
              )}
              <button type="button" className={btn} disabled={busy} onClick={send}>
                {busy ? <Loader2 className="animate-spin" size={20} aria-hidden="true" /> : null}
                Ask for my price
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-label mb-1.5 block">
        {label}
      </label>
      {children}
    </div>
  );
}
