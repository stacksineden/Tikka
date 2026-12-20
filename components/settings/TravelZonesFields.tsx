"use client";

import { stateWords, type TravelZones } from "@/lib/travel";

// Travel in zones (19 Dec 2026, lib/travel.ts): one row per distance, the nearest first. Setup,
// finish setup and Booking settings all use it. Far trips are agreed with the customer on
// WhatsApp, then added to the bill, so a wedding in Abuja or Accra never goes at a town fee.

export function TravelZonesFields({ id, city, state, cityFee, onCityFee, zones, onZones }: { id: string; city: string; state: string; cityFee: number; onCityFee: (n: number) => void; zones: TravelZones; onZones: (z: TravelZones) => void }) {
  return (
    <div className="grid gap-3">
      <span className="text-label">Travel fee by where it is</span>
      <Row title={`In ${city || "your city"}`} sub="Type 0 if there's no travel fee.">
        <Money id={`${id}-city`} value={cityFee} onChange={onCityFee} label={`Travel fee in ${city || "your city"}`} />
      </Row>
      <Toggle title={`Elsewhere in ${state ? stateWords(state) : "your state"}`} sub="Further out, still in your state." on={zones.state !== null} onClick={() => onZones({ ...zones, state: zones.state === null ? Math.max(cityFee * 3, 5000) : null })}>
        {zones.state !== null && <Money id={`${id}-state`} value={zones.state} onChange={(n) => onZones({ ...zones, state: n })} label={`Travel fee elsewhere in ${state ? stateWords(state) : "your state"}`} />}
      </Toggle>
      <Toggle title="Another state" sub="You agree travel and stay with the customer on WhatsApp, then add it to their bill." on={zones.far} onClick={() => onZones({ ...zones, far: !zones.far })} />
      <Toggle title="Outside Nigeria" sub="Destination weddings and jobs abroad, agreed the same way." on={zones.abroad} onClick={() => onZones({ ...zones, abroad: !zones.abroad })} />
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 rounded-md border border-line bg-surface-raised p-4">
      <span>
        <b className="block">{title}</b>
        <span className="text-caption text-ink-muted">{sub}</span>
      </span>
      {children}
    </div>
  );
}

function Toggle({ title, sub, on, onClick, children }: { title: string; sub: string; on: boolean; onClick: () => void; children?: React.ReactNode }) {
  return (
    <div className="grid gap-2 rounded-md border border-line bg-surface-raised p-4">
      <button type="button" aria-pressed={on} onClick={onClick} className="flex min-h-11 items-center justify-between gap-3 text-left">
        <span>
          <b className="block">{title}</b>
          <span className="text-caption text-ink-muted">{on ? sub : "You don't go there."}</span>
        </span>
        <span aria-hidden="true" className={`relative inline-block h-7 w-11.5 shrink-0 rounded-pill transition-colors ${on ? "bg-brand" : "bg-line-strong"}`}>
          <span className={`absolute top-0.75 left-0.75 size-5.5 rounded-pill bg-surface-raised transition-transform ${on ? "translate-x-4.5" : ""}`} />
        </span>
      </button>
      {children}
    </div>
  );
}

function Money({ id, value, onChange, label }: { id: string; value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[17px] text-ink-muted">₦</span>
      <input
        id={id}
        aria-label={label}
        inputMode="numeric"
        className="input h-12 pl-9 text-[17px]"
        value={value ? value.toLocaleString("en-NG") : value === 0 ? "0" : ""}
        onChange={(e) => onChange(Math.min(10_000_000, Number(e.target.value.replace(/\D/g, "")) || 0))}
      />
    </div>
  );
}
