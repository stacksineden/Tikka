"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { savePackageAction } from "@/app/app/package-actions";
import { Chip, NairaInput, Sheet } from "@/components/today/Sheet";
import { naira } from "@/lib/format";
import { monthsWord, PACKAGE_MONTHS, PACKAGE_VISITS, packageError, packageProblem, packageService, suggestPrice, type PackageOffer } from "@/lib/packages";

export type PackageChoice = { service: string; option?: string; eachKobo: number };
const keyOf = (c: { service: string; option?: string }) => `${c.service.toLowerCase()}|${(c.option ?? "").toLowerCase()}`;

/** Make or change a package: which service, how many visits, one price, how long. The price starts at about 10% off. */
export function PackageForm({ offer, choices, onClose, onSaved }: { offer?: PackageOffer; choices: PackageChoice[]; onClose: () => void; onSaved: () => void }) {
  const router = useRouter();
  const [pick, setPick] = useState(offer && choices.some((c) => keyOf(c) === keyOf(offer)) ? keyOf(offer) : choices.length === 1 ? keyOf(choices[0]) : "");
  const [visits, setVisits] = useState(offer?.visits ?? 5);
  const [price, setPrice] = useState(offer ? Math.round(offer.priceKobo / 100) : choices.length === 1 ? suggestPrice(choices[0].eachKobo, 5) / 100 : 0);
  const [months, setMonths] = useState(offer?.months ?? 6);
  // Until they type a price, it follows the service and the visits.
  const [typed, setTyped] = useState(!!offer);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const c = choices.find((x) => keyOf(x) === pick);
  const usual = c ? (c.eachKobo * visits) / 100 : 0;

  const choose = (k: string, v: number) => {
    setPick(k);
    setVisits(v);
    setError("");
    const next = choices.find((x) => keyOf(x) === k);
    if (next && !typed) setPrice(suggestPrice(next.eachKobo, v) / 100);
  };
  const save = () => {
    const input = { service: c?.service ?? "", option: c?.option, visits, priceKobo: Math.round(price * 100), months };
    const problem = packageProblem(input, c?.eachKobo ?? null);
    if (problem) return setError(packageError(problem));
    start(async () => {
      const r = await savePackageAction(offer?.id ?? null, input).catch(() => null);
      if (!r?.ok) return setError(r?.error ?? "That didn't work. Try again.");
      router.refresh();
      onSaved();
    });
  };

  return (
    <Sheet title={offer ? "Change these visits" : "Set up prepaid visits"} onClose={onClose}>
      <label className="grid gap-1.5">
        <span className="text-label">Which service?</span>
        <select className="input h-13" value={pick} onChange={(e) => choose(e.target.value, visits)}>
          <option value="" disabled>
            Pick a service
          </option>
          {choices.map((x) => (
            <option key={keyOf(x)} value={keyOf(x)}>
              {packageService(x)} · {naira(x.eachKobo / 100)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="grid gap-1.5">
        <legend className="text-label mb-1.5">How many visits?</legend>
        <div className="flex flex-wrap gap-2">
          {[...new Set([...PACKAGE_VISITS, visits])].sort((a, b) => a - b).map((v) => (
            <Chip key={v} on={visits === v} onClick={() => choose(pick, v)}>
              {v}
            </Chip>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-1.5">
        <label htmlFor="pk-price" className="text-label">
          Price for all {visits}
        </label>
        <NairaInput id="pk-price" label={`Price for all ${visits}`} value={price} onChange={(n) => (setPrice(n), setTyped(true), setError(""))} />
        {c && (
          <p className="text-caption text-ink-muted">
            Paying each time comes to {naira(usual)}.{price > 0 && price < usual ? ` They save ${naira(usual - price)}, and pay you ${naira(price / visits)} a visit.` : ""}
          </p>
        )}
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="text-label mb-1.5">How long do they have to use it?</legend>
        <div className="flex flex-wrap gap-2">
          {PACKAGE_MONTHS.map((m) => (
            <Chip key={m} on={months === m} onClick={() => (setMonths(m), setError(""))}>
              {monthsWord(m)}
            </Chip>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="text-body text-danger">{error}</p>}
      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending} onClick={save}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Save
      </button>
    </Sheet>
  );
}
