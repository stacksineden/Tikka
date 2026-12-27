import { CalendarCheck, Car, Check, Clock3, Globe, Layers, ListChecks, MessageCircle, ReceiptText, ShieldCheck, Smartphone, Sparkles, Sunrise, Users, UserX, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { CustomerVisual, DepositVisual, TodayVisual, WebsiteVisual } from "./FeatureVisuals";
import { HeroPhones } from "./HeroPhones";
import { priceLabel, type DropTier } from "@/lib/pricing";
import { PLUS_FEATURES, PLUS_GUARANTEE_SHORT, SETUP_PRICE_KOBO } from "@/lib/plus";
import { setupWhatsApp } from "@/lib/studio-shared";
import { storesLink } from "@/lib/stores";
import { storiesToShow } from "@/lib/stories";
import { lastDayLabel, type PlusSale } from "@/lib/promo";
import { SaleOnly } from "@/components/promo/SaleOnly";
import { ComparePlans } from "@/components/plus/ComparePlans";
import { payWords } from "@/lib/transfers";

// "For businesses" (usetikka.com/business), the wording agreed in docs/BUSINESS_PAGE_COPY.md: the
// website people book from, deposits, Today and Money, the customer list, drops for new customers,
// pricing (read from drop_tiers and drop_packs, so it follows /admin), FAQs. Plain and numeric
// (design/BRAND.md), no gambling words, naira as ₦.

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
        <a href="#website" className="btn btn-lg bg-transparent whitespace-nowrap text-on-night ring-1 ring-on-night-muted/40 hover:bg-night-raised max-sm:flex-1 max-sm:px-2 max-sm:text-[15px]">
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
  { say: "She came once and never came back", fix: "Know who's due back today, with the message already written.", plus: true },
  { say: "Money comes in, but you can't tell what's left", fix: "See what you made, what you spent and what you kept.", plus: true },
  { say: "Her pictures are filling up your phone", fix: "Send all her photos and videos in one link, not one by one on WhatsApp.", plus: true },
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

export function BizFeatures({ transfers = false }: { transfers?: boolean }) {
  const pay = payWords(transfers);
  return (
    <>
      <Feature
        id="website"
        eyebrow="Your website"
        title="A website people book from, free"
        body="Your page at usetikka.com/yourname: your work, your services and prices, your hours, your reviews. Clients pick a service and a free time, and it's booked. Put the link in your Instagram and WhatsApp bio."
        Icon={Globe}
        visual={<WebsiteVisual />}
        points={[
          { text: "Only your free times show, so nobody books when you're busy", Icon: CalendarCheck },
          { text: "Choices like short, medium or long braids, each with its own price and time", Icon: Layers },
          { text: "Home visits with your travel fee, and whole days for brides", Icon: Car },
          { text: "Six page styles, from soft and light to dark and bold", Icon: Smartphone },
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
          { text: "Receipts your clients can keep", Icon: ReceiptText },
          { text: "A note at 8pm: anything you spent today?", Icon: Smartphone },
        ]}
      />
      <Feature
        id="customers"
        eyebrow="Your clients"
        title="Every client, one list"
        body="Everyone who booked, bought or claimed an offer from you, by their WhatsApp number: their visits, what they spent, your notes and their birthday. When a day is full, they can join your waitlist, and you tell them when a place opens."
        small="Only you see your clients' numbers. Staff who check codes at the counter never do."
        Icon={Users}
        visual={<CustomerVisual />}
        flip
        points={[
          { text: "Notes like “sensitive eyes” or “likes medium length”, kept with each client", Icon: Users },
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
      ? { t: "No more fake alerts", d: "When a client says they've paid, you check your bank app balance and confirm it came in. Screenshots don't book anyone.", I: ShieldCheck }
      : { t: "Payments you can trust", d: "Deposits and payment links are confirmed before a booking is held. Screenshots don't book anyone.", I: ShieldCheck },
    { t: "People who owe you", d: "Every balance in one list, with a reminder you send from your own WhatsApp.", I: Wallet },
    { t: "Follow up", d: "Who's due back, who hasn't come in for a while, who to ask for a review. Each one a tap to WhatsApp.", I: MessageCircle },
  ];
  return (
    <section id="manager" className="stage scroll-mt-6 bg-night px-5 py-14 text-on-night sm:px-6 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <Eyebrow onNight>Behind your page</Eyebrow>
        <h2 className="mt-3 max-w-2xl text-heading text-on-night sm:text-display-lg">Run your whole beauty business in one place</h2>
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
function Line({ children }: { children: React.ReactNode }) {
  return (
    <li className="text-body flex items-start gap-2.5">
      <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
      {children}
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
export function BizPricing({ plusKobo, quarterKobo = null, sale, transfers = false }: { plusKobo: number | null; quarterKobo?: number | null; sale?: PlusSale | null; transfers?: boolean }) {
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
        <div className="mt-8 grid items-start gap-4 md:grid-cols-2">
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
                <span className="rounded-pill bg-brand-soft px-2.5 py-1 text-[12px] font-semibold text-brand">Grow your business</span>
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
                {quarterKobo !== null && (
                  <p className="text-body text-ink-muted">
                    or <b className="text-ink">{priceLabel(quarterKobo)}</b> for 3 months, with your own web address
                  </p>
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

export function BizFaq({ plusKobo, quarterKobo = null, transfers = false }: { tiers?: DropTier[]; plusKobo: number | null; quarterKobo?: number | null; transfers?: boolean }) {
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
      `Your website, bookings, deposits and daily tools are free. ${pay.costLine}${plusKobo ? ` Tikka Plus is ${priceLabel(plusKobo)} a month${quarterKobo ? ` or ${priceLabel(quarterKobo)} for 3 months` : ""}, for keeping you booked: client follow-up, limited offers, a loyalty card, prepaid packages, business reports and your whole team. It never renews by itself.` : ""}`,
    ],
    [
      "Can you set it up for me?",
      `Yes. Send us your price list, photos, hours, past clients' names and numbers, ID and bank details, and your page is live within 2 hours, 9am to 6pm. Send it later than that and we start the next morning. Your past clients are added the same day, and deposits start once we approve your ID. It's ${priceLabel(SETUP_PRICE_KOBO)} once, and your first month of Tikka Plus is included.`,
    ],
    [
      "How does the Tikka Plus guarantee work?",
      "If Tikka Plus doesn't bring in or save you \u20a625,000 in your first month, your next month is free. Message us on WhatsApp and we'll look at it with you.",
    ],
    ["What happens if I stop Tikka Plus?", "Nothing on your page breaks. Your photos, collections, page style, bookings and clients all stay. New limited offers wait for Tikka Plus, the loyalty card stops adding stamps (rewards already waiting still work), Today shows your top 3 jobs, \u201cMade with Tikka\u201d comes back, and adding new photos needs Tikka Plus again. The free page comes with 20 photo uploads, once."],
    ["Can I use my own web address?", "Yes, with 3 months of Tikka Plus. We\u2019ll set it up for you, like yourbusiness.com, with no \u201cMade with Tikka\u201d. Your usetikka.com link keeps working too."],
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
