"use client";

// Buying a prepaid package on the business page: their name and WhatsApp number, then their own
// package page (/pk/[token]), which has the full terms and Pay. Opens from every [data-package]
// button (PagePackages) and wears the page's colours, like the booking sheet.

import { Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { naira } from "@/lib/format";
import { BUY_PROBLEM_TEXT, monthsWord, packageService, visitsWord, type PageOffer } from "@/lib/packages";
import { normalizeNgPhone } from "@/lib/setup";
import type { SheetTheme } from "@/lib/sheet-theme";

export function BuyPackageSheet({ slug, business, offers, theme, whatsapp }: { slug: string; business: string; offers: PageOffer[]; theme: SheetTheme; whatsapp: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [offer, setOffer] = useState<PageOffer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    function onClick(e: MouseEvent) {
      const id = (e.target as Element | null)?.closest<HTMLElement>("[data-package]")?.dataset.package;
      const o = id ? offers.find((x) => x.id === id) : null;
      if (!o) return;
      setOffer(o);
      setProblem("");
      if (!ref.current?.open) ref.current?.showModal();
    }
    // Back from the package page: the button works again.
    const onShow = () => setBusy(false);
    document.addEventListener("click", onClick);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("pageshow", onShow);
    };
  }, [offers]);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!offer || busy) return;
    if (name.trim().length < 2) return setProblem("bad_name");
    if (!normalizeNgPhone(phone)) return setProblem("bad_phone");
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch("/api/package/buy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, offer: offer.id, name, phone }) });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; token?: string; reason?: string } | null;
      if (data?.ok && data.token) return window.location.assign(`/pk/${data.token}`);
      setProblem(data?.reason && BUY_PROBLEM_TEXT[data.reason] ? data.reason : "error");
    } catch {
      setProblem("error");
    }
    setBusy(false);
  }

  return (
    <dialog ref={ref} aria-label="Get this package" data-theme={theme.tone} style={theme.vars as React.CSSProperties} className="sheet m-0 mt-auto h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-ink sm:mx-auto sm:max-w-[480px]">
      <div className="flex h-full flex-col bg-surface text-ink">
        <div className="flex items-center gap-2 border-b border-line px-2 py-2">
          <span className="size-11" />
          <b className="flex-1 text-center">Get this package</b>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="grid size-11 place-items-center rounded-pill">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        {offer && (
          <form onSubmit={go} noValidate className="grid flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto px-4 pt-5 pb-6">
            <div className="grid gap-1">
              <span className="text-caption font-semibold tracking-[0.08em] uppercase" style={{ color: "var(--bf-acc)" }}>
                {packageService(offer)}
              </span>
              <h2 className="biz-serif text-[28px] leading-[1.1]">
                {visitsWord(offer.visits)} for {naira(offer.priceKobo / 100)}
              </h2>
              <p className="text-body text-ink-muted">
                Use them any time in {monthsWord(offer.months)}, at {business}.
              </p>
            </div>
            <div>
              <label htmlFor="pb-name" className="text-label mb-1.5 block">
                Your name
              </label>
              <input id="pb-name" className="input h-13 text-[17px]" value={name} onChange={(e) => (setName(e.target.value), setProblem(""))} placeholder="e.g. Chiamaka" autoComplete="name" maxLength={30} />
            </div>
            <div>
              <label htmlFor="pb-phone" className="text-label mb-1.5 block">
                WhatsApp number
              </label>
              <input id="pb-phone" className="input h-13 text-[17px]" value={phone} onChange={(e) => (setPhone(e.target.value), setProblem(""))} placeholder="0803 000 0000" inputMode="tel" autoComplete="tel-national" />
              <p className="text-caption mt-1.5 text-ink-muted">Your visits are saved to this number, so check it&apos;s right.</p>
            </div>
            {problem && (
              <p role="alert" className="text-body text-danger">
                {BUY_PROBLEM_TEXT[problem]}
              </p>
            )}
            <button type="submit" className="btn btn-lg w-full rounded-pill bg-(--bf-acc) text-(--bf-on-acc) hover:bg-(--bf-acc)" disabled={busy}>
              {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />} Continue
            </button>
            <p className="text-caption text-ink-muted">Next, you see everything about the package, then pay.</p>
            {whatsapp && (problem === "no_pay" || problem === "too_many") && (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-lg w-full rounded-pill border border-line-strong bg-surface-raised text-ink hover:bg-surface-sunken">
                Message {business}
              </a>
            )}
          </form>
        )}
      </div>
    </dialog>
  );
}
