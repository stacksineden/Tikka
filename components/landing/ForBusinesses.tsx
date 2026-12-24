import { CalendarCheck, Car, Check, Clock3, Globe, Layers, ListChecks, MessageCircle, ReceiptText, ShieldCheck, Smartphone, Sparkles, Sunrise, Users, UserX, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Tick } from "@/components/tikka/glyphs";
import { ChristmasTree } from "./ChristmasLights";
import { CustomerVisual, DepositVisual, TodayVisual, WebsiteVisual } from "./FeatureVisuals";
import { HeroDemo } from "./HeroDemo";
import { paidTier, priceLabel, type DropTier } from "@/lib/pricing";
import { PLUS_FEATURES, PLUS_GUARANTEE, SETUP_PRICE_KOBO } from "@/lib/plus";
import { setupWhatsApp } from "@/lib/studio-shared";
import { storesLink } from "@/lib/stores";
import { storiesToShow } from "@/lib/stories";
import { lastDayLabel, type PlusSale } from "@/lib/promo";
import { SaleOnly } from "@/components/promo/SaleOnly";
import { FEE_HEADLINE, FEE_HOW, TIKKA_FEE_LINE } from "@/lib/fees";
import { payWords } from "@/lib/transfers";

// "For businesses" (usetikka.com/business), the wording agreed in docs/BUSINESS_PAGE_COPY.md: the
// website people book from, deposits, Today and Money, the customer list, drops for new customers,
// pricing (read from drop_tiers and drop_packs, so it follows /admin), FAQs. Plain and numeric
// (design/BRAND.md), no gambling words, naira as ₦.

function Eyebrow({ children, onNight = false }: { children: React.ReactNode; onNight?: boolean }) {
  return <p className={`text-serial font-mono uppercase ${onNight ? "text-gold" : "text-brand"}`}>{children}</p>;
}

/* ---------------------------------------------------------------- Hero */

export function BizHero({ transfers = false }: { transfers?: boolean }) {
  const pay = payWords(transfers);
  return (
    <section className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-8 px-5 pt-4 pb-10 sm:gap-10 sm:pt-6 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-6 lg:pb-14">
      <div className="max-w-xl">
        {/* Phones get the short version of everything above the demo (one look, then the phone). */}
        <Eyebrow onNight>
          <span className="sm:hidden">Makeup, lashes, beauty, photography</span>
          <span className="hidden sm:inline">For makeup, lashes, beauty and photography across Nigeria</span>
        </Eyebrow>
        <h1 className="mt-3 text-[34px] leading-[38px] sm:mt-4 font-extrabold tracking-[-0.03em] text-on-night sm:text-display-xl sm:leading-[58px] sm:tracking-[-0.025em]">
          Your booking page, with a business manager behind it
        </h1>
        <p className="text-body-lg mt-4 max-w-lg text-on-night-muted sm:mt-5">
          Customers see your work and prices, pick a time and pay the deposit straight into your account.<span className="hidden sm:inline"> Every morning, Tikka tells you who&apos;s coming, who owes you and who to message.</span>
        </p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-pill bg-night-raised px-3.5 py-2 text-[15px] font-extrabold whitespace-nowrap text-on-night ring-1 ring-on-night-muted/30 sm:mt-5 sm:text-lg">
          <Tick className="size-5 shrink-0 text-gold" />
          {pay.heroChip}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-8">
          <Link href="/sign-up" className="btn btn-paper btn-lg">
            Start free
          </Link>
          <a href="#website" className="btn btn-lg bg-transparent text-on-night ring-1 ring-on-night-muted/40 hover:bg-night-raised">
            See how it works
          </a>
        </div>
        <ul className="text-label mt-8 hidden flex-wrap gap-x-5 gap-y-2 text-on-night-muted sm:flex">
          {["Free website and bookings", pay.heroTick, "Customers need no app"].map((t) => (
            <li key={t} className="flex items-center gap-1.5">
              <Tick className="size-4 text-gold" />
              {t}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative isolate flex justify-center lg:justify-end">
        <ChristmasTree />
        <HeroDemo transfers={transfers} />
      </div>
    </section>
  );
}

export function BizProblem() {
  return (
    <section className="border-b border-line bg-surface px-5 py-10 sm:px-6 sm:py-14">
      <p className="mx-auto max-w-3xl text-center text-[22px] leading-[30px] font-bold text-balance sm:text-heading">
        Right now, people see your work on Instagram and WhatsApp, ask the price in your DMs, then disappear. Or they book and don&apos;t come.
      </p>
    </section>
  );
}

/* ---------------------------------------------------------------- Features */

function Feature({
  id,
  eyebrow,
  title,
  body,
  points,
  small,
  lead,
  Icon,
  visual,
  flip = false,
}: {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  points: { text: string; Icon: LucideIcon }[];
  small?: string;
  /** A bold line under the points, the one to remember. */
  lead?: string;
  Icon: LucideIcon;
  /** A drawn screen of the feature (FeatureVisuals.tsx). */
  visual: React.ReactNode;
  flip?: boolean;
}) {
  return (
    <section id={id} className={`scroll-mt-6 px-5 py-14 sm:px-6 sm:py-20 ${flip ? "bg-surface-sunken" : "bg-surface"}`}>
      <div className={`mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2 lg:gap-16 ${flip ? "lg:[&>*:first-child]:order-2" : ""}`}>
        <div>
          <span className="grid size-12 place-items-center rounded-card bg-brand-soft text-brand">
            <Icon size={24} aria-hidden="true" />
          </span>
          <div className="mt-5">
            <Eyebrow>{eyebrow}</Eyebrow>
          </div>
          <h2 className="mt-3 text-heading sm:text-display-lg">{title}</h2>
          <p className="text-body-lg mt-4 max-w-xl text-ink-muted">{body}</p>
          <ul className="mt-5 sm:mt-6 grid max-w-xl gap-3">
            {/* Phones: the first two; the picture shows the rest. */}
            {points.map(({ text, Icon: P }, i) => (
              <li key={text} className={`text-body items-start gap-3 ${i < 2 ? "flex" : "hidden sm:flex"}`}>
                <P size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
          {lead && <p className="mt-6 max-w-xl text-[22px] leading-tight font-extrabold tracking-[-0.01em] sm:text-[26px]">{lead}</p>}
          {small && <p className={`text-caption max-w-xl text-ink-muted ${lead ? "mt-2" : "mt-5"}`}>{small}</p>}
        </div>
        <div className="pt-3">{visual}</div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- How it starts */

export function BizSteps() {
  const steps = [
    ["Pick what you do", "Your services and prices come filled in for your trade and your city. Change anything."],
    ["Share your link", "Put it in your Instagram and WhatsApp bio, and answer “How much?” with it."],
    ["Get booked and paid", "Customers pick a free time and pay the deposit. You see it on Today."],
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

export function BizFeatures({ transfers = false }: { transfers?: boolean }) {
  const pay = payWords(transfers);
  return (
    <>
      <Feature
        id="website"
        eyebrow="Your website"
        title="A website people book from, free"
        body="Your page at usetikka.com/yourname: your work, your services and prices, your hours, your reviews. Customers pick a service and a free time, and it's booked. Put the link in your Instagram and WhatsApp bio."
        Icon={Globe}
        visual={<WebsiteVisual />}
        points={[
          { text: "Only your free times show, so nobody books when you're busy", Icon: CalendarCheck },
          { text: "Choices like short, medium or long, each with its own price and time", Icon: Layers },
          { text: "Home visits with your travel fee, and whole days for weddings and shoots", Icon: Car },
          { text: "Six page styles, from soft and light to a photographer's gallery", Icon: Smartphone },
        ]}
      />
      <Feature
        id="deposits"
        eyebrow="No-show protection"
        title="No-shows stop costing you"
        body={pay.depositBody}
        lead={pay.depositLead}
        small={pay.depositSmall}
        Icon={Wallet}
        visual={<DepositVisual transfers={transfers} />}
        flip
        points={[
          { text: "You pick the deposit: a percentage or a fixed amount, at least ₦1,000", Icon: Wallet },
          { text: "Your booking rules show before they pay, so everyone knows where they stand", Icon: Check },
          { text: "They can move with 24 hours' notice and keep their deposit; cancelling doesn't refund it", Icon: Clock3 },
          { text: "Anyone who's missed bookings with you pays in full to book again", Icon: UserX },
          { text: "Send a payment link for a balance or a custom job, from your phone", Icon: ReceiptText },
        ]}
      />
      <Feature
        id="today"
        eyebrow="Today and Money"
        title="Know who's coming and what you made"
        body="Open Tikka in the morning and see today: who's coming, who paid their deposit, what's left to collect. Tap Paid when they pay you cash or transfer. On Sunday, see what came in, what you spent and what you kept."
        Icon={CalendarCheck}
        visual={<TodayVisual />}
        points={[
          { text: "Who still owes you, with a reminder you send from your own WhatsApp", Icon: Clock3 },
          { text: "Receipts your customers can keep", Icon: ReceiptText },
          { text: "A note at 8pm: anything you spent today?", Icon: Smartphone },
        ]}
      />
      <Feature
        id="customers"
        eyebrow="Your customers"
        title="Every customer, one list"
        body="Everyone who booked, bought or claimed an offer from you, by their WhatsApp number: their visits, what they spent, your notes and their birthday. When a day is full, they can join your waitlist, and you tell them when a place opens."
        small="Only you see your customers' numbers. Staff who check codes at the counter never do."
        Icon={Users}
        visual={<CustomerVisual />}
        flip
        points={[
          { text: "Notes like “sensitive scalp” or “likes medium length”, kept with each customer", Icon: Users },
          { text: "A birthday (day and month), so you can send a message on the day", Icon: CalendarCheck },
          { text: "A waitlist for full days, with their number ready when a place opens", Icon: Clock3 },
        ]}
      />
    </>
  );
}

/* ---------------------------------------------------------------- The business manager */

/**
 * The business manager behind the page (docs/PLAN_2027.md, docs/PHASE_2.md positioning, 21 Dec 2026):
 * what Tikka does for the owner each day. Replaced the drops band: drops are part of Tikka Plus now.
 */
export function BizManager({ transfers = false }: { transfers?: boolean }) {
  const items: { t: string; d: string; I: LucideIcon }[] = [
    { t: "Things to do, every morning", d: "Who to remind about tomorrow, who still owes you, who to message today. One button each, and the message is written for you.", I: ListChecks },
    { t: "Your day at 7am", d: "A note on your phone: how many are coming, who's first, and what's still owed.", I: Sunrise },
    transfers
      ? { t: "No more fake alerts", d: "When a customer says they've paid, you check your bank app balance and tap Got it. Screenshots don't book anyone.", I: ShieldCheck }
      : { t: "Payments you can trust", d: "Deposits and payment links are confirmed before a booking is held. Screenshots don't book anyone.", I: ShieldCheck },
    { t: "People who owe you", d: "Every balance in one list, with a reminder you send from your own WhatsApp.", I: Wallet },
    { t: "Follow up", d: "Who's due back, who hasn't come in for a while, who to ask for a review. Each one a tap to WhatsApp.", I: MessageCircle },
  ];
  return (
    <section id="manager" className="stage scroll-mt-6 bg-night px-5 py-14 text-on-night sm:px-6 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <Eyebrow onNight>Behind your page</Eyebrow>
        <h2 className="mt-3 max-w-2xl text-heading text-on-night sm:text-display-lg">A business manager that works with you every day</h2>
        <p className="text-body-lg mt-4 max-w-2xl text-on-night-muted">
          Your page takes the bookings and the deposits. Tikka keeps track of the rest: who&apos;s coming, who&apos;s paid, who owes you and who to bring back. All from your phone.
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ t, d, I }) => (
            <li key={t} className="rounded-card bg-night-raised p-5 ring-1 ring-on-night-muted/25">
              <I size={22} className="text-gold" aria-hidden="true" />
              <h3 className="text-title mt-3 text-on-night">{t}</h3>
              <p className="text-body mt-1.5 text-on-night-muted">{d}</p>
            </li>
          ))}
          <li className="rounded-card border border-dashed border-on-night-muted/40 p-5">
            <Sparkles size={22} className="text-on-night-muted" aria-hidden="true" />
            <h3 className="text-title mt-3 text-on-night">Spark, your assistant</h3>
            <p className="text-body mt-1.5 text-on-night-muted">Ask in plain words and it finds these for you, writes the messages and fills your empty slots. Part of Tikka Plus.</p>
          </li>
        </ul>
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
    ["10", "new customers came in"],
    ["₦230,000+", "spent by those customers"],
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
          <div className={`flex flex-col justify-between gap-6 rounded-card bg-brand-soft p-5 sm:p-8 ${wide ? "lg:col-span-2" : ""}`}>
            <div>
              <h3 className="text-title">One makeup artist&apos;s drop</h3>
              <p className="text-body mt-1.5 text-ink-muted">A drop is a small batch of rewards you share to bring new customers in. It comes with Tikka Plus.</p>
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
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Pricing */

/**
 * Two choices, in owners' words (agreed 27 Nov 2026): Free, and Tikka Plus. What fees and single
 * drops cost is small print under both, not a third plan. Prices come from the database
 * (drop_tiers, plus_prices), so a change in /admin changes this page.
 */
export function BizPricing({ tiers, plusKobo, quarterKobo = null, sale, transfers = false }: { tiers: DropTier[]; plusKobo: number | null; quarterKobo?: number | null; sale?: PlusSale | null; transfers?: boolean }) {
  const drop = paidTier(tiers);
  const free = [
    "Your own website, with your prices and photos",
    "Customers book a time with you online",
    "No-show protection: deposits, clear rules, and anyone who\u2019s missed before pays in full",
    "See who\u2019s coming each day, who owes you, and what came in",
    "Keep all your customers in one list, with your top 3 things to do each day",
    "You and 1 staff member",
  ];
  const Line = ({ children }: { children: React.ReactNode }) => (
    <li className="text-body flex items-start gap-2.5">
      <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
      {children}
    </li>
  );
  return (
    <section id="pricing" className="scroll-mt-6 border-t border-line bg-surface-sunken px-5 py-14 sm:px-6 sm:py-20">
      <div className="mx-auto max-w-5xl">
        <Eyebrow>Pricing</Eyebrow>
        <h2 className="mt-3 text-heading sm:text-display-lg">Simple pricing</h2>
        <div className="mt-6 rounded-card bg-ink p-5 text-surface sm:p-6">
          {transfers ? (
            <>
              <p className="text-[24px] leading-tight font-extrabold tracking-[-0.01em] sm:text-[30px]">{payWords(true).bannerTitle}</p>
              <p className="text-body mt-2 opacity-85">
                Customers pay deposits and payment links by transfer straight into your account. Tikka takes nothing: on a ₦10,000 deposit, you get ₦10,000. Cards are optional, with a
                fee of {TIKKA_FEE_LINE} that you choose who pays.
              </p>
            </>
          ) : (
            <>
              <p className="text-[24px] leading-tight font-extrabold tracking-[-0.01em] sm:text-[30px]">{FEE_HEADLINE}</p>
              <p className="text-body mt-2 opacity-85">{FEE_HOW} On a ₦10,000 deposit: your customer pays ₦10,300 and you get ₦10,000, or they pay ₦10,000 and you get ₦9,700.</p>
            </>
          )}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="flex flex-col rounded-card border border-line bg-surface-raised p-6">
            <h3 className="text-title">Free</h3>
            <p className="text-body mt-1">
              <b className="font-mono text-[22px]">₦0</b> <span className="text-ink-muted">forever. No card needed.</span>
            </p>
            <ul className="mt-5 grid flex-1 gap-3">
              {free.map((f) => (
                <Line key={f}>{f}</Line>
              ))}
            </ul>
            <Link href="/sign-up" className="btn btn-secondary btn-lg mt-6 rounded-pill">
              Start free
            </Link>
          </div>
          {plusKobo !== null && (
            <div className="flex flex-col rounded-card border-2 border-brand bg-surface-raised p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-title">Tikka Plus</h3>
                <span className="rounded-pill bg-brand-soft px-2.5 py-1 text-[12px] font-semibold text-brand">Grow your business</span>
              </div>
              {(() => {
                const usual = (
                  <p className="text-body mt-1">
                    <b className="font-mono text-[22px]">{priceLabel(plusKobo)}</b> <span className="text-ink-muted">a month</span>
                    {quarterKobo !== null && (
                      <>
                        <br />
                        <span className="text-ink-muted">or </span>
                        <b className="font-mono">{priceLabel(quarterKobo)}</b> <span className="text-ink-muted">for 3 months.</span>
                      </>
                    )}{" "}
                    <span className="text-ink-muted">It never renews by itself.</span>
                  </p>
                );
                if (!sale || sale.priceKobo >= plusKobo) return usual;
                return (
                  <SaleOnly endsAt={sale.endsAt} after={usual}>
                    <p className="text-body mt-1">
                      <s className="mr-1.5 text-ink-muted">{priceLabel(plusKobo)}</s>
                      <b className="font-mono text-[22px]">{priceLabel(sale.priceKobo)}</b> <span className="text-ink-muted">your first month</span>
                    </p>
                    <p className="text-caption mt-1 font-semibold text-gold-text">
                      {sale.label}: until {lastDayLabel(sale.endsAt)}, once per business. Then {priceLabel(plusKobo)} a month, stop any time.
                    </p>
                  </SaleOnly>
                );
              })()}
              <p className="text-body mt-5 font-semibold">Everything in Free, and Spark does the work of bringing customers back:</p>
              <ul className="mt-3 grid flex-1 gap-3">
                {PLUS_FEATURES.map((f) => (
                  <Line key={f}>{f}</Line>
                ))}
              </ul>
              <p className="text-caption mt-5 rounded-md bg-brand-soft px-3 py-2.5 text-ink">{PLUS_GUARANTEE}</p>
              <Link href="/app/plus" className="btn btn-lg mt-4 rounded-pill">
                Get Tikka Plus
              </Link>
            </div>
          )}
        </div>
        <ul className="text-body mt-6 grid gap-2 text-ink-muted">
          <li>{payWords(transfers).pricingLine}</li>
          {drop && (
            <li>
              Want new customers? Run as many drops as you like with Tikka Plus.{" "}
              <Link href="/sign-up" className="font-semibold text-brand underline underline-offset-4">
                Create your account
              </Link>
            </li>
          )}
          <li>
            Want us to set it all up for you? Your page, services, prices, booking rules and past customers, for {priceLabel(SETUP_PRICE_KOBO)} once,
            with your first month of Tikka Plus.{" "}
            <a href={setupWhatsApp()} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand underline underline-offset-4">
              Message us on WhatsApp
            </a>
          </li>
          <li>
            Want your own web address, like yourbusiness.com? It comes with 3 months of Tikka Plus.{" "}
            <a href={setupWhatsApp()} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand underline underline-offset-4">
              Message us on WhatsApp
            </a>
          </li>
          <li>
            Selling products, not appointments?{" "}
            <a href={storesLink("tikka-pricing")} className="font-semibold text-brand underline underline-offset-4">
              See Tikka Stores
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- FAQs and final call */

export function BizFaq({ plusKobo, quarterKobo = null, transfers = false }: { tiers?: DropTier[]; plusKobo: number | null; quarterKobo?: number | null; transfers?: boolean }) {
  const pay = payWords(transfers);
  const faqs: [string, string][] = [
    ["Do my customers need an app?", "No. They book on your page and get a booking pass on their phone. No app, no account."],
    ["How do I get paid?", pay.faqHow],
    ["Do I pay anything when customers pay me online?", pay.faqFee],
    ["Who refunds a deposit?", "Tikka doesn't refund payments. If you agree a refund with a customer, send it from your bank. Your booking rules say what happens when someone cancels."],
    ["Can I take bookings without deposits?", "Yes. Deposits are your choice, for every service or just some."],
    ["What is no-show protection?", "No-show protection: deposits, clear rules, and anyone who's missed before pays in full. Customers can move a booking with 24 hours' notice and keep their deposit; cancelling doesn't refund it. You set it all in Booking settings."],
    ["I work from home, or I go to customers. Does it work?", "Yes. Set where you work, your travel fee and how far you go. Customers give their address when they book."],
    ["Can my staff use it?", "Yes. Invite them to check codes and mark who came. They never see customers' numbers or your money."],
    ["Can people in other cities book me?", "Yes. Tikka is for businesses anywhere in Nigeria, and anyone with your link can book you."],
    [
      "What does it cost?",
      `Your website, bookings, deposits and daily tools are free. ${pay.costLine}${plusKobo ? ` Tikka Plus is ${priceLabel(plusKobo)} a month${quarterKobo ? ` or ${priceLabel(quarterKobo)} for 3 months` : ""} if you want Spark to bring customers back: Spark's full list every day, Follow up, a loyalty card, as many drops as you like, Money as a business manager, your whole team and 60 new photos a month.` : ""}`,
    ],
    [
      "Can you set it up for me?",
      `Yes. Send us your price list, photos, hours, past customers' names and numbers, ID and bank details, and your page is live within 2 hours, 9am to 6pm. Send it later than that and we start the next morning. Your past customers are added the same day, and deposits start once we approve your ID. It's ${priceLabel(SETUP_PRICE_KOBO)} once, and your first month of Tikka Plus is included.`,
    ],
    ["What happens if I stop Tikka Plus?", "Nothing on your page breaks. Your photos, collections, page style, bookings and customers all stay. New drops wait for Tikka Plus, the loyalty card stops adding stamps (rewards already waiting still work), Today shows your top 3 jobs, \u201cMade with Tikka\u201d comes back, and adding new photos needs Tikka Plus again. The free page comes with 20 photo uploads, once."],
    ["Can I use my own web address?", "Yes, with 3 months of Tikka Plus. We\u2019ll set it up for you, like yourbusiness.com, with no \u201cMade with Tikka\u201d. Your usetikka.com link keeps working too."],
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
