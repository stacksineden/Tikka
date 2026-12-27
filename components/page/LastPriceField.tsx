"use client";

import { Lock, Plus } from "lucide-react";
import { useState } from "react";
import { lastPriceProblem, offerPrices } from "@/lib/price-offers";
import type { ServiceItem } from "@/lib/types";

/** Last prices as typed: by option, "" for a service with one price. undefined: not touched. */
export type LastTyped = Record<string, number | undefined>;

/** What to save for this service, or what's wrong. */
export function lastToSave(s: ServiceItem, typed: LastTyped): { prices: { option?: string; naira: number }[]; error?: string } {
  const prices: { option?: string; naira: number }[] = [];
  for (const p of offerPrices(s)) {
    const naira = typed[p.option ?? ""];
    if (!naira) continue;
    const error = lastPriceProblem(naira, p.naira);
    if (error) return { prices, error: p.option ? `${p.option}: ${error}` : error };
    prices.push({ option: p.option, naira });
  }
  return { prices };
}

/**
 * The lowest an owner would take (lib/price-offers.ts), on a service in Your page and in setup. Folded until
 * they want it. Only the owner ever sees it.
 */
export function LastPriceField({ service, value, onChange }: { service: ServiceItem; value: LastTyped; onChange: (v: LastTyped) => void }) {
  const prices = offerPrices(service);
  const [open, setOpen] = useState(false);
  if (!prices.length) return null;
  if (!open && !prices.some((p) => value[p.option ?? ""]))
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center gap-3 rounded-md border border-line px-3 py-2.5 text-left">
        <Plus size={20} className="shrink-0 text-brand" aria-hidden="true" />
        <span>
          <b className="block text-[15px]">Add your last price</b>
          <span className="text-caption block text-ink-muted">The lowest you&apos;d take. Only you see it.</span>
        </span>
      </button>
    );
  return (
    <div className="grid gap-2 rounded-md border border-line p-3">
      <span className="text-label flex items-center gap-1.5">
        Your last price <Lock size={14} aria-hidden="true" /> <span className="text-caption font-normal text-ink-muted">Only you see it</span>
      </span>
      {prices.map((p) => (
        <LastPriceInput key={p.option ?? ""} label={p.option} listNaira={p.naira} value={value[p.option ?? ""]} onChange={(n) => onChange({ ...value, [p.option ?? ""]: n })} />
      ))}
      <span className="text-caption text-ink-muted">When a client&apos;s budget is this or more, Tikka says yes for you. Below it, or with none set, it comes to you on WhatsApp.</span>
    </div>
  );
}

export function LastPriceInput({ label, listNaira, value, onChange, name }: { label?: string; listNaira: number; value?: number; onChange: (n: number | undefined) => void; name?: string }) {
  const price = `₦${listNaira.toLocaleString("en-NG")}`;
  return (
    <label className="grid min-w-0 gap-1">
      {label && (
        <span className="text-caption text-ink-muted">
          {label} · {price}
        </span>
      )}
      <span className="flex h-12 items-center rounded-md border border-line-strong bg-surface-raised pl-3 focus-within:outline-2 focus-within:outline-brand">
        <span className="text-ink-muted" aria-hidden="true">
          ₦
        </span>
        <input
          inputMode="numeric"
          aria-label={`Last price for ${[name, label].filter(Boolean).join(", ") || "this service"} in naira`}
          className="h-full w-0 min-w-0 flex-1 bg-transparent pr-2 pl-1 tabular-nums outline-none"
          value={value ? value.toLocaleString("en-NG") : ""}
          placeholder={`less than ${listNaira.toLocaleString("en-NG")}`}
          onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "").slice(0, 8)) || undefined)}
        />
      </span>
    </label>
  );
}
