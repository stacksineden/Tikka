"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveLoyaltyAction } from "@/app/app/loyalty-actions";
import { Chip, NairaInput, PercentInput } from "@/components/today/Sheet";
import { halfAt, halfStepsDown, LOYALTY_SIZES, SUGGESTED_SIZES, type LoyaltyReward } from "@/lib/loyalty";
import { LoyaltyCard, type CardLook } from "./LoyaltyCard";

// Setting up the loyalty card (one screen): how many visits, the halfway reward, the full card
// reward, a minimum spend and whether past visits count. Friends are Bring a friend's (/app/friends).
// RewardField is shared with Bring a friend's setup. The card beside it
// shows what customers will see as they type.

export interface PricedService {
  id: string;
  name: string;
  priceKobo: number;
}

export type Kind = "none" | "service" | "amount" | "percent" | "own";
export interface Draft {
  kind: Kind;
  serviceId: string;
  naira: number;
  percent: number;
  /** Their own words: "Free photoshoot". */
  text: string;
}

export const toDraft = (
  r: LoyaltyReward | null,
  services: PricedService[],
  fallback: Kind,
): Draft => ({
  kind: r ? r.kind : fallback,
  serviceId: r?.kind === "service" ? r.serviceId : (services[0]?.id ?? ""),
  naira: r?.kind === "amount" ? Math.round(r.kobo / 100) : 2000,
  percent: r?.kind === "percent" ? r.percent : 20,
  text: r?.kind === "own" ? r.text : "",
});

export function fromDraft(d: Draft, services: PricedService[]): LoyaltyReward | null {
  if (d.kind === "service") {
    const s = services.find((x) => x.id === d.serviceId);
    return s
      ? {
          kind: "service",
          serviceId: s.id,
          name: s.name,
          priceKobo: s.priceKobo,
        }
      : null;
  }
  if (d.kind === "amount")
    return d.naira > 0 ? { kind: "amount", kobo: d.naira * 100 } : null;
  if (d.kind === "percent")
    return d.percent > 0 ? { kind: "percent", percent: d.percent } : null;
  if (d.kind === "own")
    return d.text.trim().length >= 3
      ? { kind: "own", text: d.text.trim() }
      : null;
  return null;
}

export function RewardField({
  id,
  title,
  hint,
  value,
  onChange,
  services,
  optional,
}: {
  id: string;
  title: string;
  hint?: string;
  value: Draft;
  onChange: (d: Draft) => void;
  services: PricedService[];
  optional?: boolean;
}) {
  const kinds: [Kind, string][] = [
    ...(optional ? ([["none", "Nothing"]] as [Kind, string][]) : []),
    ["service", "A free service"],
    ["amount", "Money off"],
    ["percent", "% off"],
    ["own", "Your own words"],
  ];
  return (
    <fieldset className="grid gap-2.5">
      <legend className="text-label mb-1.5">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {kinds.map(([k, label]) => (
          <Chip
            key={k}
            on={value.kind === k}
            onClick={() => onChange({ ...value, kind: k })}
          >
            {label}
          </Chip>
        ))}
      </div>
      {value.kind === "service" &&
        (services.length ? (
          <select
            id={`${id}-svc`}
            aria-label={`${title}: which service`}
            className="h-13 rounded-md border border-line-strong bg-surface-raised px-3 text-[17px]"
            value={value.serviceId}
            onChange={(e) => onChange({ ...value, serviceId: e.target.value })}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · ₦
                {Math.round(s.priceKobo / 100).toLocaleString("en-NG")}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-caption text-danger">
            Add a service with a price on Your page first.
          </p>
        ))}
      {value.kind === "amount" && (
        <NairaInput
          id={`${id}-amt`}
          value={value.naira}
          onChange={(n) => onChange({ ...value, naira: n })}
          label={`${title}: how much off`}
        />
      )}
      {value.kind === "percent" && (
        <PercentInput
          id={`${id}-pct`}
          value={value.percent}
          onChange={(n) => onChange({ ...value, percent: n })}
          label={`${title}: percent off`}
        />
      )}
      {value.kind === "own" && (
        <label className="grid gap-1.5">
          <span className="text-caption text-ink-muted">
            What they get, as it should read on the card
          </span>
          <input
            id={`${id}-own`}
            className="input h-13 text-[17px]"
            value={value.text}
            maxLength={40}
            onChange={(e) => onChange({ ...value, text: e.target.value })}
            placeholder="e.g. Free photoshoot"
            autoComplete="off"
          />
          <span className="text-caption text-ink-muted">
            Nothing comes off the bill: you give it at the visit.
          </span>
        </label>
      )}
      {hint && <p className="text-caption text-ink-muted">{hint}</p>}
    </fieldset>
  );
}

export function LoyaltySetup({
  look,
  services,
  initial,
  onSaved,
}: {
  look: CardLook;
  services: PricedService[];
  initial: {
    size: number;
    half: LoyaltyReward | null;
    full: LoyaltyReward | null;
    friend?: LoyaltyReward | null;
    minNaira: number;
    countPast: boolean;
    on: boolean;
  } | null;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [size, setSize] = useState(initial?.size ?? 6);
  const [half, setHalf] = useState<Draft>(
    toDraft(
      initial ? initial.half : { kind: "amount", kobo: 200_000 },
      services,
      initial ? "none" : "amount",
    ),
  );
  const [full, setFull] = useState<Draft>(
    toDraft(
      initial?.full ?? null,
      services,
      services.length ? "service" : "percent",
    ),
  );
  const [min, setMin] = useState(initial?.minNaira ?? 0);
  const [countPast, setCountPast] = useState(initial?.countPast ?? true);

  const halfR = fromDraft(half, services);
  const fullR = fromDraft(full, services);
  const h = halfAt(size);
  // Prices a % reward for the step-down check: the middle priced service.
  const typicalKobo = [...services].sort((a, b) => a.priceKobo - b.priceKobo)[Math.floor((services.length - 1) / 2)]?.priceKobo ?? 0;

  const save = () =>
    start(async () => {
      setError("");
      if (!fullR) return setError("Say what they get when the card is full.");
      const r = await saveLoyaltyAction({
        size,
        half: halfR,
        full: fullR,
        friend: null,
        minNaira: min,
        countPast,
      });
      if (!r.ok) return setError(r.error);
      onSaved?.();
      router.refresh();
    });

  return (
    // Side by side only when its own box is wide (the setup page), stacked in the Change sheet.
    <div className="@container">
      <div className="grid gap-5 @3xl:grid-cols-[1fr_340px] @3xl:items-start">
        <div className="grid gap-5">
          <fieldset className="grid gap-2">
            <legend className="text-label mb-1.5">
              How many visits on a card?
            </legend>
            <div className="flex flex-wrap gap-2">
              {LOYALTY_SIZES.map((n) => (
                <Chip key={n} on={size === n} onClick={() => setSize(n)}>
                  {n}
                </Chip>
              ))}
            </div>
            <p className="text-caption text-ink-muted">
              {SUGGESTED_SIZES.includes(size)
                ? "4 to 6 suits most businesses: customers reach a reward while it still feels close."
                : `Most customers come every 4 to 6 weeks, so ${size} visits can take most of a year. 4 to 6 keeps the reward in sight.`}
            </p>
          </fieldset>
          <RewardField
            id="half"
            title={`Halfway reward · visit ${h}`}
            hint="Something small, so they don't wait long. Or nothing."
            value={half}
            onChange={setHalf}
            services={services}
            optional
          />
          <RewardField
            id="full"
            title={`Full card reward · visit ${size}`}
            value={full}
            onChange={setFull}
            services={services}
          />
          {halfStepsDown(halfR, fullR, typicalKobo) && (
            <p role="alert" className="text-body rounded-md bg-gold-soft px-4 py-3">
              Your halfway reward is worth as much as the full card, or more. Make the full card the bigger one, so customers have a reason to keep coming.
            </p>
          )}
          <div className="grid gap-1.5">
            <label htmlFor="ly-min" className="text-label">
              Only visits over{" "}
              <span className="font-normal text-ink-muted">(optional)</span>
            </label>
            <NairaInput
              id="ly-min"
              value={min}
              onChange={setMin}
              label="Minimum spend for a visit to count"
            />
            <p className="text-caption text-ink-muted">
              {min
                ? `A visit counts when they pay ${"₦" + min.toLocaleString("en-NG")} or more.`
                : "Every paid visit counts."}
            </p>
          </div>
          <label className="flex min-h-14 items-center justify-between gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
            <span className="grid gap-0.5">
              <b>Count visits from the last 12 months</b>
              <span className="text-caption text-ink-muted">
                Your regulars start with the visits they&apos;ve already made.
              </span>
            </span>
            <input
              type="checkbox"
              className="size-6 accent-brand"
              checked={countPast}
              onChange={(e) => setCountPast(e.target.checked)}
            />
          </label>
          {error && (
            <p role="alert" className="text-caption font-semibold text-danger">
              {error}
            </p>
          )}
          <button
            type="button"
            className="btn min-h-13 w-full rounded-pill"
            disabled={pending}
            onClick={save}
          >
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
            {initial ? "Save changes" : "Turn on loyalty card"}
          </button>
          {initial && (
            <p className="text-caption text-ink-muted">
              Changes apply from each customer&apos;s next visit. Rewards
              already waiting are kept.
            </p>
          )}
        </div>
        <div className="grid gap-2 @3xl:sticky @3xl:top-6">
          <span className="text-label text-ink-muted">
            What your customers see
          </span>
          {fullR ? (
            <LoyaltyCard
              look={look}
              program={{ size, half: halfR, full: fullR }}
              holder="Ada"
              state={{
                card: 1,
                onCard: Math.min(2, size - 1),
                total: 2,
                friends: 0,
                halfUsed: false,
                ready: [],
              }}
            />
          ) : (
            <p className="text-caption text-ink-muted">
              Pick the full card reward to see the card.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
