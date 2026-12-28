import type { Metadata } from "next";
import { PLAN_NAMES } from "@/lib/plus";
import { CheckCircle2, Gift, Package } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BuyPack } from "@/components/settings/BuyPack";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { getBusiness, getDropPacks, getDrops, getDropTiers, getPayments, getVouchers } from "@/lib/data";
import { clockTime, count, shortDate } from "@/lib/format";
import type { Payment } from "@/lib/payments";
import { packLine, paidTier, priceFor, priceLabel, type DropTier } from "@/lib/pricing";
import { getSessionUser } from "@/lib/session";
import { PACK_MONTHS, voucherLines } from "@/lib/vouchers";
import { LoadingGrid } from "@/components/ui/Loading";


/** Single drops and season packs aren't sold any more, founding members included (decided 5 Dec 2026; buy_pack() refuses). */
const SINGLE_DROPS_ON = false;
export const metadata: Metadata = { title: "Paid to Tikka" };

const STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: "Paid", cls: "bg-success-soft text-success" },
  pending: { label: "Waiting for payment", cls: "bg-gold-soft text-gold-text" },
  failed: { label: "Failed", cls: "bg-danger-soft text-danger" },
  abandoned: { label: "Not completed", cls: "bg-surface-sunken text-ink-muted" },
};

/** No Tikka counts next to prices: old Small, Medium and Large payments read as what they were. */
function what(p: Payment, tiers: DropTier[], dropName: Map<string, string>): { title: string; detail: string } {
  const tier = tiers.find((t) => t.id === p.toTier);
  const size = tier?.label ?? "Offer";
  if (p.kind === "pack") return { title: "Season pack", detail: "3 offers" };
  if (p.kind === "plus") return { title: PLAN_NAMES[p.plan ?? "plus"], detail: (p.planDays ?? 30) > 30 ? "3 months" : "A month" };
  const title = (p.dropId && dropName.get(p.dropId)) || "Offer";
  return { title, detail: p.kind === "upgrade" ? `More Tikkas · ${size}` : size };
}

async function Payments({ searchParams }: { searchParams: PageProps<"/app/settings/payments">["searchParams"] }) {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  if (user.role !== "owner") redirect("/app/redeem");
  const [business, payments, drops, tiers, packs, vouchers, sp] = await Promise.all([
    getBusiness(user),
    getPayments(user),
    getDrops(user),
    getDropTiers(),
    getDropPacks(),
    getVouchers(user),
    searchParams,
  ]);
  if (!business) redirect("/app/start");
  const now = new Date();
  const ready = voucherLines(vouchers, now);
  const dropName = new Map(drops.map((d) => [d.id, d.name]));
  const drop = paidTier(tiers);

  return (
    <div className="grid gap-4">
      {sp.pack === "1" && (
        <p role="status" className="text-body flex items-center gap-2 rounded-card bg-success-soft p-4 text-success">
          <CheckCircle2 size={20} aria-hidden="true" />
          Season pack paid. Your offers are ready to publish.
        </p>
      )}

      {/* Since 5 Dec 2026 drops come only with Tikka Plus, founding members too (docs/PLAN_DEC_2026.md): this
          page is drops they can still publish without paying (packs already bought, gifts), and receipts. */}
      {ready.length > 0 && (
      <section className="flex items-start gap-3 rounded-card border border-line bg-surface-raised p-4 sm:p-6" aria-labelledby="ready-h">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-brand-soft text-brand">
          <Gift size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="ready-h" className="text-title text-[17px] leading-6">
            Limited offers you can publish without paying
          </h2>
          {ready.length ? (
            <ul className="text-body mt-1 grid gap-1">
              {ready.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : (
            <p className="text-body mt-1 text-ink-muted">
              None right now. With Tikka Plus you can run as many offers as you like.
            </p>
          )}
        </div>
      </section>
      )}

      {SINGLE_DROPS_ON && business.foundingMember && (
      <section className="rounded-card border border-line bg-surface-raised p-4 sm:p-6" aria-labelledby="price-h">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="price-h" className="text-title text-[17px] leading-6">
            Each offer
          </h2>
          {drop && <span className="text-title text-[17px] tabular-nums">{priceLabel(priceFor(drop, business.foundingMember))}</span>}
        </div>
        <p className="text-body mt-1 text-ink-muted">The same price for any offer, big or small.</p>
        {business.foundingMember && drop && drop.foundingPriceKobo < drop.priceKobo && <p className="text-caption mt-1 text-ink-muted">Founding member price.</p>}
        {drop?.guaranteeMinRedemptions && (
          <p className="text-caption mt-2 text-ink-muted">
            Paid offers come with a promise: if one brings fewer than {count(drop.guaranteeMinRedemptions)} clients, your next offer is free (once).
          </p>
        )}
      </section>
      )}

      {/* Season packs: founding members only since 3 Dec 2026 (everyone else runs drops with Tikka Plus). */}
      {SINGLE_DROPS_ON && packs.length > 0 && business.foundingMember && (
        <section className="grid gap-3" aria-labelledby="packs-h">
          <div className="px-1">
            <h2 id="packs-h" className="text-title text-[17px] leading-6">
              Season packs
            </h2>
            <p className="text-body text-ink-muted">Pay once for a few offers and save. Use them within {PACK_MONTHS} months.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {packs.map((p) => {
              const tier = tiers.find((t) => t.id === p.tierId);
              if (!tier) return null;
              const line = packLine(p, tier, business.foundingMember);
              return (
                <article key={p.id} className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-surface-sunken text-ink">
                      <Package size={20} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-title text-[17px] leading-6">{line.title}</h3>
                      <p className="text-caption text-ink-muted">For Black Friday, December and Valentine&apos;s</p>
                    </div>
                    <span className="text-title ml-auto text-[17px] tabular-nums">{line.price}</span>
                  </div>
                  {line.saving && <p className="text-label text-success">{line.saving}</p>}
                  <BuyPack packId={p.id} label={`Buy for ${line.price}`} />
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="rounded-card border border-line bg-surface-raised" aria-labelledby="history-h">
        <h2 id="history-h" className="text-title px-4 pt-4 text-[17px] leading-6 sm:px-6">
          What you&apos;ve paid Tikka
        </h2>
        {payments.length === 0 ? (
          <p className="text-body px-4 pb-5 pt-2 text-ink-muted sm:px-6">
            Nothing yet. When you pay for Tikka Plus{business.foundingMember ? " or an offer" : ""}, your receipt shows here.{" "}
            {!business.foundingMember && (
              <Link href="/app/plus" className="text-brand">
                See Tikka Plus
              </Link>
            )}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {payments.map((p) => {
              const s = STATUS[p.status];
              const w = what(p, tiers, dropName);
              return (
                <li key={p.id} className="grid gap-1 px-4 py-3 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-body font-semibold">{w.title}</span>
                    <span className="text-title text-[17px] tabular-nums">{priceLabel(p.amountKobo)}</span>
                  </div>
                  <div className="text-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-muted">
                    <span className={`rounded-pill px-2 py-0.5 font-semibold ${s.cls}`}>{s.label}</span>
                    <span>{w.detail}</span>
                    <span>
                      {shortDate(p.paidAt ?? p.createdAt)}, {clockTime(p.paidAt ?? p.createdAt)}
                    </span>
                    <span className="font-mono">{p.reference}</span>
                  </div>
                  {p.status === "pending" && (
                    <Link href={`/app/pay?payment=${p.id}`} className="text-label inline-flex min-h-11 items-center justify-self-start text-brand">
                      Finish paying
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function PaymentsPage(props: PageProps<"/app/settings/payments">) {
  return (
    <SettingsPage title="Paid to Tikka" intro="Tikka Plus, offers and your receipts. What your clients pay you is on Money.">
      <Suspense fallback={<LoadingGrid />}>
        <Payments searchParams={props.searchParams} />
      </Suspense>
    </SettingsPage>
  );
}
