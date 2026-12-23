import { naira } from "@/lib/format";
import { monthsWord, packageSaving, packageService, visitsWord, type PageOffer } from "@/lib/packages";
import type { SheetTheme } from "@/lib/sheet-theme";

const SHOWN = 3;

/**
 * Prepaid packages on the business page (docs/PACKAGES.md), under the services in every page style. It
 * wears the page's own colours (lib/sheet-theme.ts). The "!" classes win over the styles' own resets
 * (styles.css: `.st p`, `.st button`). Each opens BuyPackageSheet ([data-package]).
 */
export function PagePackages({ offers, theme, className = "" }: { offers: PageOffer[]; theme: SheetTheme; className?: string }) {
  if (!offers.length) return null;
  const rest = offers.slice(SHOWN);
  return (
    <div id="packages" data-theme={theme.tone} style={{ ...theme.vars, color: "var(--ink)" } as React.CSSProperties} className={`mt-14 scroll-mt-6 rounded-card bg-surface-sunken px-4 py-7 text-left normal-case sm:px-8 sm:py-9 ${className}`}>
      <h3 className="biz-serif text-[28px] leading-[1.1] tracking-[-0.01em]">Pay once, come many times</h3>
      <p className="mt-2! text-[15px] leading-normal text-ink-muted">Book any time that suits you. No deposit, because it&apos;s already paid.</p>
      <ul className="mt-5! grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {offers.slice(0, SHOWN).map((o) => (
          <Offer key={o.id} o={o} />
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="group mt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center text-[15px] font-semibold underline underline-offset-4 group-open:hidden [&::-webkit-details-marker]:hidden">See {rest.length} more</summary>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((o) => (
              <Offer key={o.id} o={o} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Offer({ o }: { o: PageOffer }) {
  const { usualKobo, savedKobo } = packageSaving(o);
  return (
    <li className="flex flex-col gap-3 rounded-card border border-line bg-surface-raised p-4">
      <div className="flex-1">
        <p className="text-[17px] leading-snug font-semibold [overflow-wrap:anywhere]">
          {visitsWord(o.visits)} · {packageService(o)}
        </p>
        <p className="mt-1.5! flex flex-wrap items-baseline gap-x-2">
          <span className="text-[24px] leading-tight font-bold">{naira(o.priceKobo / 100)}</span>
          {savedKobo > 0 && (
            <s className="text-[15px] text-ink-muted">
              <span className="sr-only">instead of </span>
              {naira(usualKobo / 100)}
            </s>
          )}
        </p>
        <p className="mt-1! text-[14px] text-ink-muted">
          {savedKobo > 0 && <b className="font-semibold text-ink">You save {naira(savedKobo / 100)} · </b>}
          {monthsWord(o.months)} to use it
        </p>
      </div>
      <button type="button" data-package={o.id} className="btn min-h-12 w-full rounded-pill bg-(--bf-acc)! px-5! text-[15px]! font-semibold! text-(--bf-on-acc)!">
        Get this package<span className="sr-only">: {visitsWord(o.visits)}, {packageService(o)}</span>
      </button>
    </li>
  );
}
