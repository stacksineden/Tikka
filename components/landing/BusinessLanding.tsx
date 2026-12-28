import { BizFaq, BizFinal, BizHero, BizPricing, BizProblem, BizSteps, BizStories } from "@/components/landing/ForBusinesses";
import { BisiStory } from "@/components/landing/BisiStory";
import { HomeSeason } from "@/components/landing/HomeSeason";
import { LiveTotals } from "@/components/landing/LiveTotals";
import { StudioStrip } from "@/components/landing/StudioAndSpark";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { getDropTiers } from "@/lib/data";
import { dbPlusPrices, dbPlusSale } from "@/lib/plus-db";
import { dbTransfersPublic } from "@/lib/payouts-db";
import { SalePopup } from "@/components/promo/SalePopup";
import { lastDayLabel } from "@/lib/promo";
import { priceLabel } from "@/lib/pricing";
import { Suspense } from "react";

// The business page (docs/BUSINESS_PAGE_COPY.md). Since 5 Dec 2026 it is usetikka.com itself and
// usetikka.com/business shows exactly the same (flyers print /business); the customer search is at
// /find (docs/PLAN_DEC_2026.md, Step 2b).

// Starts with the brand and says the country, so a search for "Tikka Nigeria" or "usetikka" finds it.
export const BUSINESS_TITLE = "Tikka · Booking and deposits for beauty businesses in Nigeria";
export const BUSINESS_DESCRIPTION = "A free booking page where clients pick a time and pay the deposit straight to your account, with a business manager behind it. For makeup artists, lash and nail techs, hairstylists and gele artists across Nigeria.";

export async function BusinessLanding() {
  const [tiers, prices, sale, transfers] = await Promise.all([
    getDropTiers(),
    dbPlusPrices().catch(() => null),
    dbPlusSale().catch(() => null),
    dbTransfersPublic().catch(() => false),
  ]);
  const plusKobo = prices?.monthKobo ?? null;
  const proKobo = prices?.proKobo ?? null;
  const quarterKobo = prices?.quarterKobo ?? null;
  return (
    <div className="relative isolate">
      {/* The season hangs from the very top, behind the header's and the hero's words. */}
      <HomeSeason reveal />
      <div className="stage -mb-px bg-night pb-px">
        <SiteHeader />
      </div>
      <main className="overflow-x-clip">
        <div className="stage bg-night">
          <BizHero transfers={transfers} />
          <Suspense fallback={null}>
            <LiveTotals />
          </Suspense>
        </div>
        <BizProblem />
        <BizSteps />
        <BisiStory transfers={transfers} />
        <BizStories />
        <BizPricing plusKobo={plusKobo} proKobo={proKobo} quarterKobo={quarterKobo} sale={sale} transfers={transfers} />
        <BizFaq tiers={tiers} plusKobo={plusKobo} proKobo={proKobo} quarterKobo={quarterKobo} transfers={transfers} />
        <StudioStrip />
        <BizFinal />
      </main>
      <SiteFooter />
      {sale && (
        <SalePopup
          kind="plus"
          endsAt={sale.endsAt}
          lastDay={lastDayLabel(sale.endsAt)}
          price={priceLabel(sale.priceKobo)}
          was={sale.fullKobo ? priceLabel(sale.fullKobo) : undefined}
        />
      )}
    </div>
  );
}
