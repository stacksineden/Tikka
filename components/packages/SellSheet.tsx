"use client";

import { Check, Loader2, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { sellPackageAction } from "@/app/app/package-actions";
import { useOneName, type KnownCustomer } from "@/components/clients/OneName";
import { Chip, Sheet } from "@/components/today/Sheet";
import { matchesSearch, phoneKey, phoneTail, repeatedNames } from "@/lib/clients";
import { naira } from "@/lib/format";
import { waLink } from "@/lib/ledger";
import { packageOfferMessage, packageService, visitsWord, type PackageOffer } from "@/lib/packages";
import type { SellHow } from "@/lib/packages-data";

/** Sell one: who it's for, then a payment link to send, or "They've paid me already" (cash, transfer, card). */
export function SellSheet({ offer, customers, businessName, onClose }: { offer: PackageOffer; customers: KnownCustomer[]; businessName: string; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [paidMe, setPaidMe] = useState(false);
  const [error, setError] = useState("");
  const [sold, setSold] = useState<{ url: string; paid: boolean } | null>(null);
  const [pending, start] = useTransition();
  const oneName = useOneName(customers, name, phone, setName);
  const first = name.trim().split(/\s+/)[0] || "them";
  const picked = customers.some((c) => c.phone === phoneKey(phone));
  const list = picked ? [] : customers.filter((c) => matchesSearch(c, name.trim().toLowerCase())).slice(0, 6);
  const twice = repeatedNames(customers);

  const sell = (how: SellHow) => {
    if (name.trim().length < 2) return setError("Add their name.");
    if (!phoneKey(phone)) return setError("Type their WhatsApp number, like 0803 123 4567.");
    if (oneName.waiting) return setError("Pick which name to use first.");
    setError("");
    start(async () => {
      const r = await sellPackageAction(offer.id, { name, phone }, how).catch(() => null);
      if (!r?.ok) return setError(r?.error ?? "That didn't work. Try again.");
      setSold({ url: r.url, paid: r.paid });
      router.refresh();
    });
  };

  if (sold) {
    const text = sold.paid ? `Hi ${first}, your ${visitsWord(offer.visits)} for ${packageService(offer)} at ${businessName} are ready to use. See how many you have left any time: ${sold.url}` : packageOfferMessage(businessName, name, offer, sold.url);
    const href = waLink(phoneKey(phone) ?? undefined, text);
    return (
      <Sheet title={sold.paid ? "Sold" : "Ready to send"} onClose={onClose}>
        <p className="text-body flex gap-2">
          <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
          {sold.paid ? `${first} has ${visitsWord(offer.visits)}. ${naira(offer.priceKobo / 100)} is in your Money today.` : `Send ${first} the link. Their visits start when they pay.`}
        </p>
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-lg w-full rounded-pill">
            <MessageCircle size={20} aria-hidden="true" /> {sold.paid ? `Send ${first} their prepaid visits` : `Send it to ${first}`}
          </a>
        )}
        <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" onClick={onClose}>
          {sold.paid ? "Done" : "Close"}
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title="Who is it for?" onClose={onClose}>
      <p className="text-body text-ink-muted">
        {visitsWord(offer.visits)} · {packageService(offer)} · <b className="text-ink">{naira(offer.priceKobo / 100)}</b>
      </p>
      {list.length > 0 && (
        <div>
          <span className="text-caption mb-1.5 block text-ink-muted">{name.trim() ? "Is it one of your clients?" : "Your clients"}</span>
          <div className="flex flex-wrap gap-2">
            {list.map((c) => (
              <Chip key={c.phone} on={false} onClick={() => (setName(c.name), setPhone(c.phone), setError(""))}>
                {c.name}
                {twice.has(c.name.trim().split(/\s+/)[0].toLowerCase()) && <span className="ml-1 font-mono text-xs font-normal opacity-80">{phoneTail(c.phone)}</span>}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <label className="grid gap-1.5">
        <span className="text-label">Their name</span>
        <input className="input h-13" value={name} maxLength={30} autoComplete="off" onChange={(e) => (setName(e.target.value), setError(""))} placeholder="Ada" />
      </label>
      <label className="grid gap-1.5">
        <span className="text-label">Their WhatsApp number</span>
        <input className="input h-13" type="tel" inputMode="tel" value={phone} autoComplete="off" onChange={(e) => (setPhone(e.target.value), oneName.fillFrom(e.target.value), setError(""))} placeholder="0803 123 4567" />
      </label>
      {oneName.ui}
      {error && <p role="alert" className="text-body text-danger">{error}</p>}
      {!paidMe ? (
        <>
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending} onClick={() => sell("link")}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Make their payment link
          </button>
          <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" disabled={pending} onClick={() => setPaidMe(true)}>
            They&apos;ve paid me already
          </button>
        </>
      ) : (
        <div className="grid gap-2">
          <span className="text-label">How did they pay the {naira(offer.priceKobo / 100)}?</span>
          <div className="grid grid-cols-3 gap-2">
            {(["cash", "transfer", "card"] as const).map((m) => (
              <button key={m} type="button" className="btn min-h-13 rounded-pill capitalize" disabled={pending} onClick={() => sell(m)}>
                {m}
              </button>
            ))}
          </div>
          <button type="button" className="text-label min-h-11 justify-self-start text-ink-muted" onClick={() => setPaidMe(false)}>
            Back
          </button>
        </div>
      )}
    </Sheet>
  );
}
