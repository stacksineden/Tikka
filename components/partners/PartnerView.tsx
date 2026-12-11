import { Check, Circle } from "lucide-react";
import { PartnerShare } from "@/components/partners/PartnerShare";
import { Logo } from "@/components/site/Logo";
import { naira, shortDate } from "@/lib/format";
import { PARTNER_BONUS_KOBO, PARTNER_SHARE, businessEarned, partnerTotals, type PartnerPage } from "@/lib/partners";
import { PLUS_FEATURES } from "@/lib/plus";

// The partner's own page (/p/[token]): drawn from partner_page() and the Tikka Plus prices.

const k = (kobo: number) => naira(kobo / 100);
const monthYear = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

export function PartnerView({ p, monthKobo, quarterKobo, help }: { p: PartnerPage; monthKobo: number; quarterKobo: number | null; help: string | null }) {
  const first = p.name.split(/\s+/)[0];
  const t = partnerTotals(p);
  const month = monthKobo;
  const quarter = quarterKobo;
  const share = (kobo: number) => k(Math.round(kobo * PARTNER_SHARE));

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl grid-cols-1 content-start gap-5 px-4 pb-12 pt-5 sm:px-6">
      <Logo height={26} festive={false} />
      <div>
        <h1 className="text-heading">Hi {first}, here&apos;s how you&apos;re doing</h1>
        <p className="text-body mt-1 text-ink-muted">Your Tikka partner page. Keep this link to yourself: it shows what you&apos;ve earned.</p>
      </div>

      {p.paused && (
        <p role="status" className="text-body rounded-md bg-gold-soft px-4 py-3">
          Your link is paused, so new businesses aren&apos;t counted for now. Businesses you already brought still count. Message Tikka about it.
        </p>
      )}

      <section className="grid gap-4 rounded-card bg-night p-5 text-on-night" data-theme="light">
        <div>
          <p className="text-label text-gold">Owed to you</p>
          <p className="font-mono text-[36px] leading-tight font-bold">{k(t.owedKobo)}</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            ["Businesses", String(p.businesses.length)],
            ["Earned", k(t.earnedKobo)],
            ["Paid to you", k(t.paidKobo)],
          ].map(([label, v]) => (
            <div key={label} className="rounded-md bg-white/10 px-3 py-2.5">
              <p className="text-caption opacity-75">{label}</p>
              <p className="font-mono text-[17px] font-bold">{v}</p>
            </div>
          ))}
        </div>
        <p className="text-caption opacity-75">
          {p.bank
            ? `Tikka pays what's owed by the 5th of each month to ${p.bank.bankName} ••••${p.bank.last4}${p.bank.accountName ? ` (${p.bank.accountName})` : ""}. Wrong account? Message Tikka.`
            : "Tikka pays what's owed by the 5th of each month. Send Tikka your bank and account number on WhatsApp so we can pay you."}
        </p>
      </section>

      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <h2 className="text-title">What you earn</h2>
        <ul className="grid gap-3">
          <li className="text-body">
            <b className="block">{k(PARTNER_BONUS_KOBO)} for each business that takes its first deposit</b>
            <span className="text-ink-muted">The first time a customer books them and pays a deposit online.</span>
          </li>
          <li className="text-body">
            <b className="block">{Math.round(PARTNER_SHARE * 100)}% of their Tikka Plus, for a year</b>
            <span className="text-ink-muted">
              Every Tikka Plus payment they make in their first 12 months: {share(month)} of each {k(month)} month
              {quarter ? `, ${share(quarter)} of each ${k(quarter)} for 3 months` : ""}.
            </span>
          </li>
        </ul>
        <div className="rounded-md bg-brand-soft px-4 py-3">
          <p className="text-body">
            <b>Your money grows with every business you bring.</b> 10 businesses on Tikka Plus every month is {share(month * 10)} a month for you, plus {k(PARTNER_BONUS_KOBO * 10)} when they each take their first deposit.
          </p>
        </div>
        <p className="text-caption text-ink-muted">The full terms are in your partner agreement.</p>
      </section>

      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <h2 className="text-title">Your link</h2>
        <PartnerShare code={p.code} />
        <p className="text-caption text-ink-muted">
          A business counts as yours when they set up Tikka within 30 days of opening your link on their phone, or when they type your code,{" "}
          <b className="font-mono text-ink">{p.code}</b>, as their referral code when they set up.
        </p>
      </section>

      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <h2 className="text-title">What to tell them</h2>
        <p className="text-body text-ink-muted">Tikka is free for every business: a booking page, customers who book a time and pay a deposit before they come, and their customer list. With Tikka Plus they also get:</p>
        <ul className="grid gap-1.5">
          {PLUS_FEATURES.map((f) => (
            <li key={f} className="text-body flex gap-2">
              <Check size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
              {f}
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <h2 className="text-title">Businesses you brought</h2>
        {p.businesses.length === 0 ? (
          <p className="text-body text-ink-muted">None yet. They show here as soon as they set up with your link or code.</p>
        ) : (
          <ul className="grid gap-3">
            {p.businesses.map((b, i) => {
              const steps: [boolean, string][] = [
                [true, `Joined ${shortDate(b.joinedAt)}`],
                [!!b.firstDepositAt, b.firstDepositAt ? `First deposit ${shortDate(b.firstDepositAt)}: ${k(PARTNER_BONUS_KOBO)}` : `First deposit: ${k(PARTNER_BONUS_KOBO)} when it comes`],
                [b.plusKobo > 0, b.plusKobo > 0 ? `Tikka Plus: ${k(b.plusKobo)} paid, ${share(b.plusKobo)} to you` : "Tikka Plus: not yet"],
              ];
              return (
                <li key={i} className="grid gap-2 rounded-md border border-line p-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      {b.slug ? (
                        <a href={`/${b.slug}`} className="text-body block truncate font-semibold underline">
                          {b.name}
                        </a>
                      ) : (
                        <b className="text-body block truncate">{b.name}</b>
                      )}
                      <span className="text-caption text-ink-muted">{b.onPlus ? "On Tikka Plus now · " : ""}30% until {monthYear(b.endsAt)}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[17px] font-bold">{k(businessEarned(b))}</span>
                  </div>
                  <ul className="grid gap-1">
                    {steps.map(([done, label]) => (
                      <li key={label} className={`text-caption flex items-center gap-2 ${done ? "" : "text-ink-muted"}`}>
                        {done ? <Check size={16} className="shrink-0 text-success" aria-hidden="true" /> : <Circle size={16} className="shrink-0" aria-hidden="true" />}
                        {label}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {p.payouts.length > 0 && (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
          <h2 className="text-title">Paid to you</h2>
          <ul className="grid gap-1.5">
            {p.payouts.map((o, i) => (
              <li key={i} className="text-body flex justify-between gap-3">
                <span className="text-ink-muted">{shortDate(o.paidOn)}</span>
                <b className="font-mono">{k(o.amountKobo)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {help && (
        <a href={help} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-12 justify-self-start rounded-pill">
          Questions? Message Tikka
        </a>
      )}
    </main>
  );
}
