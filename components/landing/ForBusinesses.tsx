import { LIMITED_OFFERS, PREPAID_VISITS } from "@/lib/features";
import { Check, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { HeroPhones } from "./HeroPhones";
import { priceLabel, type DropTier } from "@/lib/pricing";
import { PLUS_FEATURES, PLUS_GUARANTEE_SHORT, PRO_FEATURES, SETUP_PRICE_KOBO, sparkLine, type Plan } from "@/lib/plus";
import { setupWhatsApp } from "@/lib/studio-shared";
import { storesLink } from "@/lib/stores";
import { storiesToShow } from "@/lib/stories";
import { lastDayLabel, type PlusSale } from "@/lib/promo";
import { SaleOnly } from "@/components/promo/SaleOnly";
import { ComingSoon, ComparePlans } from "@/components/plus/ComparePlans";
import { payWords } from "@/lib/transfers";

// "For businesses" (usetikka.com/business): the hero, what owners struggle with, how it starts, the
// client's story in the middle (BisiStory.tsx), what businesses say, pricing (read from drop_tiers and
// drop_packs, so it follows /admin), FAQs. Plain and numeric (design/BRAND.md), no gambling words, naira as ₦.

function Eyebrow({ children, onNight = false }: { children: React.ReactNode; onNight?: boolean }) {
  return <p className={`text-serial font-mono uppercase ${onNight ? "text-gold" : "text-brand"}`}>{children}</p>;
}

/* ---------------------------------------------------------------- Hero */

// The hero (24 Dec 2026): what the owner gets in one line, and Tikka doing it on real screens (HeroPhones).
export function BizHero({ transfers = false }: { transfers?: boolean }) {
  const pay = payWords(transfers);
  return (
    <section className="hero-words relative mx-auto max-w-6xl px-5 pb-8 sm:px-6 sm:pb-12 sm:text-center lg:pb-20">
      <Eyebrow onNight>
        <span className="block max-w-[165px] sm:max-w-none">
          <span className="max-sm:hidden">For </span>makeup, lashes, nails, hair and gele
        </span>
      </Eyebrow>
      <h1 className="mt-3 max-w-[270px] text-[min(35px,9vw)] leading-[1.06] font-extrabold tracking-[-0.035em] text-on-night sm:mx-auto sm:max-w-none sm:text-[60px] sm:leading-[62px] sm:text-balance lg:max-w-[11.5em] lg:text-[64px] lg:leading-[66px]">
        Get booked <br className="sm:hidden" />
        while your <br className="sm:hidden" />
        hands are busy
      </h1>
      <p className="mx-auto mt-5 max-w-[620px] text-[17px] leading-[26px] text-on-night-muted sm:mt-4 sm:text-[19px] sm:leading-[29px]">
        Reply late and they book someone else. With Tikka, they see your price, pick a time and pay the deposit while you work.
      </p>
      <div className="mt-8 flex items-center gap-2.5 sm:mt-5 sm:justify-center sm:gap-3">
        <Link href="/sign-up" className="btn btn-paper btn-lg max-sm:flex-1 max-sm:px-3">
          Start free
        </Link>
        <a href="#story" className="btn btn-lg bg-transparent whitespace-nowrap text-on-night ring-1 ring-on-night-muted/40 hover:bg-night-raised max-sm:flex-1 max-sm:px-2 max-sm:text-[15px]">
          See how it works
        </a>
      </div>
      <p className="mt-4 text-[15px] font-semibold text-on-night max-sm:hidden">{pay.heroChip}</p>
      <div className="-mx-5 mt-14 overflow-hidden px-5 pb-10 sm:mx-0 sm:mt-5 sm:px-0 sm:pt-2 min-[900px]:overflow-x-visible min-[900px]:overflow-y-clip min-[900px]:pb-0">
        <HeroPhones base="/landing/hero" />
      </div>
      <p className="-mt-4 pb-8 text-center text-[15px] font-semibold text-on-night sm:hidden">{pay.heroChip}</p>
    </section>
  );
}

// What beauty owners struggle with, in their own words, and what Tikka does about each (27 Dec 2026:
// the page speaks to beauty businesses only). `plus` marks what comes with Tikka Plus.
const STRUGGLES: { say: string; fix: string; plus?: true }[] = [
  { say: "“How much?” all day, then silence", fix: "Send one link. She sees your work, your prices and your free times." },
  { say: "You replied late, so she booked someone else", fix: "She books by herself, even while you're doing someone's face." },
  { say: "She booked and didn't come", fix: "She pays a deposit first. If she doesn't come, you keep it." },
  { say: "“I've sent it”, but nothing came in", fix: "Nothing is booked until you check your bank app and confirm." },
  { say: "“I'll balance you later”", fix: "See everyone who owes you, and remind them on WhatsApp in one tap." },
  { say: "Her pictures are filling up your phone", fix: "Send all her photos and videos in one link, not one by one on WhatsApp.", plus: true },
  { say: "She came once and never came back", fix: "Know who's due back today, with the message already written.", plus: true },
  { say: "Money comes in, but you can't tell what's left", fix: "See what you made, what you spent and what you kept.", plus: true },
];

export function BizProblem() {
  return (
    <section aria-labelledby="struggles-h" className="border-b border-line bg-surface px-5 py-14 sm:px-6 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <h2 id="struggles-h" className="text-heading sm:text-display-lg">Does this sound like your week?</h2>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {STRUGGLES.map(({ say, fix, plus }) => (
            <li key={say} className="flex flex-col rounded-card border border-line bg-surface-raised p-5">
              <h3 className="text-title">{say}</h3>
              <p className="text-body mt-2 text-ink-muted">{fix}</p>
              {plus && <p className="mt-auto pt-3 text-[13px] font-semibold text-brand">With Tikka Plus</p>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- How it starts */

export function BizSteps() {
  const steps = [
    ["Pick what you do", "Your services and prices come filled in for your trade and your city. Change anything."],
    ["Share your link", "Put it in your Instagram and WhatsApp bio, and answer “How much?” with it."],
    ["Get booked and paid", "Clients pick a free time and pay the deposit. You see it on Today."],
  ];
  return (
    <section className="bg-surface px-5 pt-12 pb-2 sm:px-6 sm:pt-16">
      <div className="mx-auto max-w-6xl">
        <Eyebrow>How it starts</Eyebrow>
        <h2 className="mt-3 text-heading sm:text-display-lg">Live in about 10 minutes, from your phone</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {steps.map(([t, d], i) => (
            <li key={t} className="rounded-card border border-line bg-surface-raised p-5">
              <span className="text-serial grid size-9 place-items-center rounded-pill bg-ink font-mono text-surface">{i + 1}</span>
              <h3 className="text-title mt-4">{t}</h3>
              <p className="text-body mt-1.5 text-ink-muted">{d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- What businesses say */

/**
 * Real owners' words, right before the price (lib/stories.ts: only with their yes), and what one
 * drop did for a makeup artist (the same result as on the Tikka Plus page).
 */
export function BizStories() {
  const stories = storiesToShow();
  if (!stories.length) return null;
  // Two quotes fill the row, so the drop card takes its own.
  const wide = stories.length % 2 === 0;
  const drop = [
    ["21", "people claimed"],
    ["10", "new clients came in"],
    ["₦230,000+", "spent by those clients"],
  ];
  return (
    <section id="stories" className="scroll-mt-6 bg-surface px-5 py-14 sm:px-6 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <Eyebrow>From business owners</Eyebrow>
        <h2 className="mt-3 text-heading sm:text-display-lg">What businesses say</h2>
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          {stories.map((s) => (
            <figure key={s.slug} className="flex flex-col justify-between gap-6 rounded-card border border-line bg-surface-raised p-5 sm:p-8">
              <blockquote className={`leading-snug font-bold tracking-[-0.01em] ${s.quote.length > 200 ? "text-[19px] sm:text-[21px]" : "text-[22px] sm:text-[26px]"}`}>“{s.quote}”</blockquote>
              <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span>
                  <span className="text-title block">
                    {s.name ? `${s.name}, ${s.business}` : s.business}
                  </span>
                  <span className="text-body text-ink-muted">{s.place}</span>
                </span>
                <Link href={`/${s.slug}`} className="text-label inline-flex min-h-11 items-center text-brand underline underline-offset-4">
                  See their page
                </Link>
              </figcaption>
            </figure>
          ))}
          {LIMITED_OFFERS && (
            <div className={`flex flex-col justify-between gap-6 rounded-card bg-brand-soft p-5 sm:p-8 ${wide ? "lg:col-span-2" : ""}`}>
              <div>
                <h3 className="text-title">One makeup artist&apos;s limited offer</h3>
                <p className="text-body mt-1.5 text-ink-muted">It&apos;s a small batch of rewards you share to bring new clients in. It comes with Tikka Plus.</p>
              </div>
              <dl className={`grid gap-3 ${wide ? "lg:grid-cols-3 lg:gap-6" : ""}`}>
                {drop.map(([n, label]) => (
                  <div key={label} className={`flex flex-row-reverse items-baseline justify-between gap-4 border-t border-line pt-3 ${wide ? "lg:justify-end lg:gap-3" : ""}`}>
                    <dt className={`text-body text-right ${wide ? "lg:text-left" : ""}`}>{label}</dt>
                    <dd className="text-[26px] leading-none font-extrabold tracking-[-0.01em]">{n}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-caption text-ink-muted">The gifts cost about ₦45,000. Results differ from business to business.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Pricing */

/**
 * Three plans (agreed 28 Dec 2026): Free, Tikka Plus and Tikka Pro, told apart by what an owner can
 * see running out: space, staff and (once it's built) messages to Spark. Prices come from the
 * database (plus_prices), so a change in /admin changes this page.
 */
function Line({ children }: { children: React.ReactNode }) {
  return (
    <li className="text-body flex items-start gap-2.5">
      <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
      {children}
    </li>
  );
}

/** Spark's AI isn't built yet, so its line never reads as something they get today. */
function SparkSoon({ plan }: { plan: Plan }) {
  return (
    <li className="text-body flex items-start gap-2.5 text-ink-muted">
      <Sparkles size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        {sparkLine(plan)} <ComingSoon className="ml-1 inline-block align-middle" />
      </span>
    </li>
  );
}

function Price({ kobo, after }: { kobo: number; after: string }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <b className="text-[40px] leading-none font-extrabold tracking-[-0.03em]">{kobo === 0 ? "₦0" : priceLabel(kobo)}</b>
      <span className="text-body text-ink-muted">{after}</span>
    </p>
  );
}

// Pricing (26 Dec 2026, after reading how other booking apps do theirs): the price, a button, the
// guarantee, then features in a few words. Nothing is explained here; the comparison folds under it and
// fees, web addresses and Tikka Stores are in the questions.
export function BizPricing({ plusKobo, proKobo = null, quarterKobo = null, sale, transfers = false }: { plusKobo: number | null; proKobo?: number | null; quarterKobo?: number | null; sale?: PlusSale | null; transfers?: boolean }) {
  const free = ["Booking website", "Online bookings", transfers ? "Deposits, 0% on bank transfers" : "Deposits", "Quotes and instalments for brides and big jobs", "No-show protection", "Client list", "Reviews"];
  const onSale = plusKobo !== null && sale && sale.priceKobo < plusKobo ? sale : null;
  return (
    <section id="pricing" className="scroll-mt-6 border-t border-line bg-surface-sunken px-5 py-14 sm:px-6 sm:py-20">
      <div className="mx-auto max-w-5xl">
        <Eyebrow>Pricing</Eyebrow>
        <h2 className="mt-3 text-heading sm:text-display-lg">
          Free gets you booked. <br className="max-sm:hidden" />
          Tikka Plus keeps you booked.
        </h2>
        <div className="mt-8 grid items-start gap-4 lg:grid-cols-3">
          <div className="rounded-card border border-line bg-surface-raised p-6">
            <h3 className="text-title">Free</h3>
            <p className="text-body mt-1 text-ink-muted">For getting your bookings online</p>
            <div className="mt-5">
              <Price kobo={0} after="forever" />
            </div>
            <Link href="/sign-up" className="btn btn-secondary btn-lg mt-5 w-full rounded-pill">
              Start free
            </Link>
            <ul className="mt-6 grid gap-3">
              {free.map((f) => (
                <Line key={f}>{f}</Line>
              ))}
            </ul>
          </div>
          {plusKobo !== null && (
            <div className="rounded-card border-2 border-brand bg-surface-raised p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-title">Tikka Plus</h3>
                <span className="rounded-pill bg-brand-soft px-2.5 py-1 text-[12px] font-semibold text-brand">For working alone</span>
              </div>
              <p className="text-body mt-1 text-ink-muted">For staying fully booked</p>
              <div className="mt-5 grid gap-1.5">
                {onSale ? (
                  <SaleOnly endsAt={onSale.endsAt} after={<Price kobo={plusKobo} after="a month" />}>
                    <Price kobo={onSale.priceKobo} after="your first month" />
                    <p className="text-caption mt-1 font-semibold text-gold-text">
                      {onSale.label}: until {lastDayLabel(onSale.endsAt)}, once per business. Then {priceLabel(plusKobo)} a month.
                    </p>
                  </SaleOnly>
                ) : (
                  <Price kobo={plusKobo} after="a month" />
                )}
              </div>
              <Link href="/app/plus" className="btn btn-lg mt-5 w-full rounded-pill">
                Get Tikka Plus
              </Link>
              <p className="text-body mt-4 flex items-start gap-2.5 rounded-md bg-brand-soft px-3.5 py-3 font-semibold">
                <ShieldCheck size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                {PLUS_GUARANTEE_SHORT}
              </p>
              <p className="text-body mt-6 font-semibold">Everything in Free, plus:</p>
              <ul className="mt-3 grid gap-3">
                {PLUS_FEATURES.map((f) => (
                  <Line key={f}>{f}</Line>
                ))}
                <SparkSoon plan="plus" />
              </ul>
              <p className="text-caption mt-5 text-ink-muted">It never renews by itself.</p>
            </div>
          )}
          {proKobo !== null && (
            <div className="rounded-card border border-line bg-surface-raised p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-title">Tikka Pro</h3>
                <span className="rounded-pill bg-brand-soft px-2.5 py-1 text-[12px] font-semibold text-brand">For teams</span>
              </div>
              <p className="text-body mt-1 text-ink-muted">For more space and your whole team</p>
              <div className="mt-5 grid gap-1.5">
                <Price kobo={proKobo} after="a month" />
                {quarterKobo !== null && (
                  <p className="text-body text-ink-muted">
                    or <b className="text-ink">{priceLabel(quarterKobo)}</b> for 3 months
                  </p>
                )}
              </div>
              <Link href="/app/plus#pro" className="btn btn-secondary btn-lg mt-5 w-full rounded-pill">
                Get Tikka Pro
              </Link>
              <p className="text-body mt-6 font-semibold">Everything in Tikka Plus, with more:</p>
              <ul className="mt-3 grid gap-3">
                {PRO_FEATURES.map((f) => (
                  <Line key={f}>{f}</Line>
                ))}
                <SparkSoon plan="pro" />
              </ul>
              <p className="text-caption mt-5 text-ink-muted">It never renews by itself.</p>
            </div>
          )}
        </div>
        {plusKobo !== null && (
          <div className="mt-4">
            <ComparePlans />
          </div>
        )}
        <p className="text-body mt-6 text-ink-muted">
          <b className="text-ink">Want us to set it all up for you?</b> {priceLabel(SETUP_PRICE_KOBO)} once, with your first month of Tikka Plus.{" "}
          <a href={setupWhatsApp()} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand underline underline-offset-4">
            Message us on WhatsApp
          </a>
        </p>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- FAQs and final call */

export function BizFaq({ plusKobo, proKobo = null, quarterKobo = null, transfers = false }: { tiers?: DropTier[]; plusKobo: number | null; proKobo?: number | null; quarterKobo?: number | null; transfers?: boolean }) {
  const pay = payWords(transfers);
  const faqs: [string, React.ReactNode][] = [
    ["Do my clients need an app?", "No. They book on your page and get a booking pass on their phone. No app, no account."],
    ["How do I get paid?", pay.faqHow],
    ["Do I pay anything when clients pay me online?", pay.faqFee],
    ["Who refunds a deposit?", "Tikka doesn't refund payments. If you agree a refund with a client, send it from your bank. Your booking rules say what happens when someone cancels."],
    ["Can I take bookings without deposits?", "Yes. Deposits are your choice, for every service or just some."],
    ["What is no-show protection?", "No-show protection: deposits, clear rules, and anyone who's missed before pays in full. Clients can move a booking with 24 hours' notice and keep their deposit; cancelling doesn't refund it. You set it all in Booking settings."],
    ["I work from home, or I go to clients. Does it work?", "Yes. Set where you work, your travel fee and how far you go. Clients give their address when they book."],
    ["Can my staff use it?", "Yes. Invite them to check codes and mark who came. They never see clients' numbers or your money."],
    ["Can people in other cities book me?", "Yes. Tikka is for beauty businesses anywhere in Nigeria, and anyone with your link can book you."],
    [
      "What does it cost?",
      `Your website, bookings, deposits and daily tools are free. ${pay.costLine}${plusKobo ? ` Tikka Plus is ${priceLabel(plusKobo)} a month, for keeping you booked: client follow-up, ${LIMITED_OFFERS ? "limited offers, " : ""}a loyalty card, ${PREPAID_VISITS ? "prepaid visits, " : ""}50 GB for clients' photos and videos, and business reports.${proKobo ? ` Tikka Pro is ${priceLabel(proKobo)} a month${quarterKobo ? `, or ${priceLabel(quarterKobo)} for 3 months` : ""}: the same tools with 200 GB and your whole team.` : ""} Neither renews by itself.` : ""}`,
    ],
    [
      "Can you set it up for me?",
      `Yes. Send us your price list, photos, hours, past clients' names and numbers, ID and bank details, and your page is live within 2 hours, 9am to 6pm. Send it later than that and we start the next morning. Your past clients are added the same day, and deposits start once we approve your ID. It's ${priceLabel(SETUP_PRICE_KOBO)} once, and your first month of Tikka Plus is included.`,
    ],
    [
      "How does the Tikka Plus guarantee work?",
      "If Tikka Plus doesn't bring in or save you \u20a625,000 in your first month, your next month is free. Message us on WhatsApp and we'll look at it with you.",
    ],
    ["What happens if I stop Tikka Plus?", `Nothing on your page breaks. Your photos, collections, page style, bookings and clients all stay. ${LIMITED_OFFERS ? "New limited offers wait for Tikka Plus. " : ""}The loyalty card stops adding stamps (rewards already waiting still work), Today shows your top 3 jobs, \u201cMade with Tikka\u201d comes back, and adding new photos to your page needs Tikka Plus again. The free page comes with 20 photo uploads, once.`],
    ["Does my space refill every month?", "No. It's the most you can keep at one time: 50 GB on Tikka Plus, 200 GB on Tikka Pro. Your files stay from month to month while your plan is on, and deleting some makes room for more. If you move to a smaller plan, nothing is deleted, but you can't add more until you're back under its space."],
    ["What if I run out of space?", "Nothing stops working. Your bookings, deposits and links you've already sent carry on. To add more files, delete ones your clients have saved or move to a bigger plan."],
    ["What happens to my files if I stop paying?", "They stay for 30 days, and you can still open and save them. We warn you four times before anything is deleted. Renew in those 30 days and everything stays. After that, they're deleted for good."],
    ["Can I move from Tikka Plus to Tikka Pro?", "Yes, any time. Tikka Pro starts straight away, and the Tikka Plus days you've paid for wait until it ends, so you don't lose them."],
    ["Can I use my own web address?", "Yes, with 3 months of Tikka Pro. We\u2019ll set it up for you, like yourbusiness.com, with no \u201cMade with Tikka\u201d. Your usetikka.com link keeps working too."],
    [
      "I sell products, not appointments. Is there something for me?",
      <>
        Yes, Tikka Stores builds online stores for people who sell products.{" "}
        <a href={storesLink("tikka-pricing")} className="font-semibold text-brand underline underline-offset-4">
          See Tikka Stores
        </a>
      </>,
    ],
  ];
  return (
    <section id="faq" className="scroll-mt-6 bg-surface px-5 py-14 sm:px-6 sm:py-20">
      <div className="mx-auto max-w-3xl">
        <Eyebrow>Questions</Eyebrow>
        <h2 className="mt-3 text-heading sm:text-display-lg">Questions businesses ask first</h2>
        <div className="mt-8 divide-y divide-line rounded-card border border-line bg-surface-raised">
          {faqs.map(([q, a]) => (
            <details key={q} className="group px-5">
              <summary className="text-body flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold">
                {q}
                <span className="text-xl text-ink-muted transition-transform group-open:rotate-45" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="text-body pb-4 text-ink-muted">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function BizFinal() {
  return (
    <section className="stage bg-night px-5 py-16 text-center sm:px-6 sm:py-20">
      <h2 className="text-heading text-on-night sm:text-display-lg">Your page can be live today</h2>
      <p className="text-body-lg mx-auto mt-3 max-w-lg text-on-night-muted">Pick what you do, add your services and photos, and share your link. It takes about 10 minutes.</p>
      <Link href="/sign-up" className="btn btn-paper btn-lg mt-7">
        Start free
      </Link>
    </section>
  );
}
