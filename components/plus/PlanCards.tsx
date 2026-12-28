import { Check, Sparkles } from "lucide-react";
import { ComingSoon } from "@/components/plus/ComparePlans";
import { BuyPlus } from "@/components/plus/PlusActions";
import { fileSize } from "@/lib/client-files";
import { shortDate } from "@/lib/format";
import { PLAN_NAMES, PLUS_FEATURES, PLUS_GUARANTEE_SHORT, PRO_FEATURES, plusDaysLeft, sparkLine, type Plan } from "@/lib/plus";
import type { PlusState } from "@/lib/plus-db";
import { priceLabel } from "@/lib/pricing";

// The plan an owner is on with the space they've used, then Tikka Plus and Tikka Pro with their
// buttons (28 Dec 2026). /dev/plans shows every case (development only).

/** What the page says about their plan, worked out once. */
export function planFacts(state: PlusState | null) {
  const price = state?.priceKobo ? priceLabel(state.priceKobo) : null;
  // The Christmas sale: their first month at the sale price, once (the server prices it).
  const sale = state?.sale && state.priceKobo && state.sale.priceKobo < state.priceKobo ? { ...state.sale, price: priceLabel(state.sale.priceKobo) } : null;
  const quarter = state?.quarter ? { ...state.quarter, label: priceLabel(state.quarter.priceKobo) } : null;
  const on = !!state?.until;
  const pro = state?.plan === "pro";
  // On Pro, Pro's own end; any days after it are Tikka Plus.
  const ends = pro ? state.proUntil : state?.until;
  const left = plusDaysLeft(ends);
  const plusAfter = pro && !!state.until && !!ends && new Date(state.until).getTime() > new Date(ends).getTime();
  const proPrice = state?.proKobo ? priceLabel(state.proKobo) : null;
  return { price, sale, quarter, on, pro, ends, left, plusAfter, proPrice };
}

function PlanHead({ id, name, price, was }: { id: string; name: string; price: string | null; was?: string | null }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 id={id} className="text-title">
        {name}
      </h2>
      {price && (
        <span className="text-body">
          {was && <s className="mr-1.5 text-ink-muted">{was}</s>}
          <b className="font-mono text-[20px]">{price}</b> <span className="text-ink-muted">a month</span>
        </span>
      )}
    </div>
  );
}

/** What a plan adds, with Spark's AI last and marked as coming. */
function PlanList({ items, plan }: { items: string[]; plan: Plan }) {
  return (
    <ul className="-mt-2 grid gap-2.5">
      {items.map((f) => (
        <li key={f} className="text-body flex items-start gap-2.5">
          <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
          {f}
        </li>
      ))}
      <li className="text-body flex items-start gap-2.5 text-ink-muted">
        <Sparkles size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          {sparkLine(plan)} <ComingSoon className="ml-1 inline-block align-middle" />
        </span>
      </li>
    </ul>
  );
}

/** Clients' photos and videos: how much of the plan's space is taken. Fuller than full can happen when a plan ends. */
export function SpaceBar({ used, limit, short = false }: { used: number; limit: number; short?: boolean }) {
  const share = Math.min(1, used / limit);
  const full = used >= limit;
  return (
    <div className="grid gap-1.5">
      <p className="text-body">
        <b>{fileSize(used)}</b> of {fileSize(limit)} used{!short && <> for clients&apos; photos and videos</>}
      </p>
      <div className="h-2.5 overflow-hidden rounded-pill bg-surface-sunken" role="img" aria-label={`${Math.round(share * 100)}% used`}>
        <div className={`h-full rounded-pill ${share >= 0.9 ? "bg-danger" : "bg-brand"}`} style={{ width: `${used ? Math.max(2, share * 100) : 0}%` }} />
      </div>
      {share >= 0.9 && (
        <p className="text-caption text-ink-muted">
          {full ? "It's full. " : "Nearly full. "}Delete files you don&apos;t need, or move to a bigger plan, to add more.
        </p>
      )}
    </div>
  );
}

export function PlanCards({ state, demo = false }: { state: PlusState | null; demo?: boolean }) {
  const { price, sale, quarter, on, pro, ends, left, plusAfter, proPrice } = planFacts(state);
  return (
    <>
      {state && (
        <section className={`grid gap-3 rounded-card border-2 p-5 ${on ? "border-success" : "border-line"} bg-surface-raised`} aria-labelledby="your-plan">
          <div>
            <h2 id="your-plan" className="text-title">
              You&apos;re on {PLAN_NAMES[state.plan]}
            </h2>
            {on && (
              <p className="text-body text-ink-muted">
                Until {shortDate(ends!)} · {left} {left === 1 ? "day" : "days"} left
                {plusAfter ? `. Then Tikka Plus until ${shortDate(state.until!)}.` : ""}
              </p>
            )}
          </div>
          {state.spaceLimit > 0 && <SpaceBar used={state.spaceUsed} limit={state.spaceLimit} />}
        </section>
      )}

      {!on && <p className="text-body rounded-md bg-brand-soft px-4 py-3 font-semibold">{PLUS_GUARANTEE_SHORT}</p>}

      <section className={`grid gap-4 rounded-card border-2 p-5 ${pro ? "border-line bg-surface-raised" : "border-brand bg-brand-soft"}`} aria-labelledby="plan-plus">
        <PlanHead id="plan-plus" name="Tikka Plus" price={sale ? sale.price : price} was={sale ? price : null} />
        <p className="text-body font-semibold">Everything in Free, plus:</p>
        <PlanList items={PLUS_FEATURES} plan="plus" />
        {demo ? (
          <p className="text-caption text-ink-muted">Plans aren&apos;t in the demo.</p>
        ) : price ? (
          <>
            <BuyPlus
              plan="monthly"
              secondary={pro}
              label={`${state?.plan === "plus" ? "Add a month" : "Get Tikka Plus"} · ${sale ? `${sale.price} (Christmas price)` : price}`}
            />
            {pro && <p className="text-caption -mt-2 text-ink-muted">It starts when your Tikka Pro ends.</p>}
          </>
        ) : (
          <p className="text-caption text-ink-muted">Tikka Plus isn&apos;t on sale right now.</p>
        )}
      </section>

      {(proPrice || demo) && (
        <section id="pro" className={`grid scroll-mt-20 gap-4 rounded-card border-2 p-5 ${pro ? "border-brand bg-brand-soft" : "border-line bg-surface-raised"}`} aria-labelledby="plan-pro">
          <PlanHead id="plan-pro" name="Tikka Pro" price={proPrice} />
          <p className="text-body font-semibold">Everything in Tikka Plus, with more:</p>
          <PlanList items={PRO_FEATURES} plan="pro" />
          {!demo && (
            <>
              <BuyPlus plan="pro" secondary={!pro} label={`${pro ? "Add a month" : "Get Tikka Pro"} · ${proPrice}`} />
              {quarter && <BuyPlus plan="quarter" secondary label={`${pro ? "Add 3 months" : "3 months"} · ${quarter.label}`} />}
              {state?.plan === "plus" && (
                <p className="text-caption -mt-2 text-ink-muted">
                  Tikka Pro starts today. The {left} {left === 1 ? "day" : "days"} of Tikka Plus you have left wait until it ends.
                </p>
              )}
            </>
          )}
        </section>
      )}
      {!demo && <p className="text-caption -mt-2 text-ink-muted">Pay by card or bank transfer. Nothing is charged again unless you pay again.</p>}
    </>
  );
}
