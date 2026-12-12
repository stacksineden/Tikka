# Plan, December 2026

Agreed 5 Dec 2026 between the founder and Claude. Planning only: nothing here is built yet.
After this list, building stops and the focus moves to sales. Prices and fees are frozen for 90 days
from release; results are checked on 6 March 2027 (businesses paying through Tikka every 2 weeks,
how many buy Plus, drop claim rate vs a 20% target, new customers per drop, returns within 60 days).

Background research: `reports/` and `research_notes/`.

## Decisions

1. **Drops are the core.** "Tikka turns the people who watch your posts into customers."
2. **Two plans only: Free and Tikka Plus.**
   - **Free = running your business day to day:** business page, every page style, 20 photo uploads (once: removing one doesn't give it back, decided 8 Dec 2026),
     bookings, deposits and payment links, Today, Calendar, Customers, Money, receipts, evening
     and tomorrow alerts, reviews, business cards, QR poster, the "ID checked by Tikka" badge.
   - **Plus = getting more customers:** ₦10,000 a month or ₦25,000 for 3 months (lead with the
     3 months). A drop every month (3 in a quarter), drop results, "Bring them back" lists,
     featured first in search, 60 new photos a month (up to 300, 8 videos), no "Made with
     Tikka", own web address, help from the founder on WhatsApp.
3. **No free drops.** New businesses don't get a free first drop; every unused free drop is
   removed (the two verified businesses already used theirs). Drops come only with Plus. Kept as
   an /admin switch in case it's wanted later. Businesses brought in by partners and ambassadors
   get a gifted drop and 1 month of Plus (by hand, from /admin).
4. **The guarantee sells Plus:** if a drop brings fewer than 5 customers, the next drop is free.
5. **Payment fee: 3% of the payment, at least ₦200, at most ₦2,500**, Paystack's fee paid out of
   it. The owner chooses who pays ("My customer pays the fee" / "I'll pay the fee"); until they
   choose, the owner pays. Owners see exactly what they receive. Replaces the 5% customer fee and
   the old 1% capped at ₦8,000.
6. **Inactive businesses** (never set up or used Tikka) may be deleted, after notice, to save
   database space.
7. **Fee choices later** (an owner asked, 5 Dec 2026): a choice per service (customer pays on big
   services, owner on small ones) or splitting it (owner pays Paystack's part, customer pays
   Tikka's). Not now: everyone starts on the default (the owner pays) with one switch. Step 1 keeps
   the choice in one place so a per-service choice can be added later without changing payments.
8. **Later, not now:** quote link for event jobs, "give a card to a friend" (rewarded only when
   the friend comes in), neighbour swaps, next visit booked at the counter with "1 of 3" progress.

9. **Founding members move to Plus like everyone** (decided 5 Dec 2026). Single drops and season
   packs are no longer sold to anyone. Packs and drops a business already paid for still work.
   The terms promised founding prices, so the lawyer sees this change first.

## The engineering list

Sizes: **S** under a day, **M** 1–3 days, **L** about a week. About 3–4 weeks in all, released as
one update.

### Part A: the fee (first; the 90-day freeze starts when it's live)

1. **New fee, owner chooses who pays** (L). Switch in Get paid and Booking settings; "Customer
   pays ₦10,300 · you receive ₦10,000" / "Customer pays ₦10,000 · you receive ₦9,700"; deposits
   and payment links; links made before keep their old fee. `lib/fees.ts`, a new migration
   replacing `private.customer_fee_kobo()` / `private.tikka_share_for()`, a per-business fee
   choice, `pay_link_checkout()`, `booking_checkout()`, `complete_pay_link()`,
   `complete_booking_deposit()`, `lib/deposit-checkout.ts`, `lib/paystack.ts`,
   `app/api/pay/route.ts`, `/api/book-v2/price`, the pass's Finish paying, the /admin switch
   (`customer_fee_switch`). **Paystack:** test "owner pays" in test mode; confirm Tikka's rate.
2. **Every "You keep 100%" line** (S). `lib/fees.ts` (`KEEP_ALL`),
   `components/landing/ForBusinesses.tsx`, `components/payments/PaymentsTeaser.tsx`,
   `app/app/(shell)/settings/get-paid/page.tsx`, `content/help/get-paid.json`,
   `content/help/take-bookings-and-deposits.json`, `app/(site)/terms/page.tsx`.
   **Lawyer:** terms, privacy, acceptable use.
3. **Tell current owners** (S). Notice on Today and Get paid, with the switch.

### Part B: Tikka Plus

4. **3 months for ₦25,000** with one drop per month (M). `plus_prices`, `buy_plus()`,
   `complete_payment()`, admin Prices.
5. **Remove free drops** (S–M). Stop the `signup` voucher for new businesses (admin switch,
   off); one-off removal of unused `signup` vouchers on production, list shown to the founder
   and run only on his OK. `lib/vouchers.ts`.
5b. **No more single drops or season packs** (S). `buy_pack()` and single-drop payments refuse
    everyone, founding members included; `quote()` / `quoteDrop()` drop the founding path; pricing,
    FAQs and help say Plus. Drops and packs already paid for keep working. **Lawyer:** the terms
    promised founding prices.
6. **"Gift 1 month of Plus" in /admin**, with its drop (S).
7. **Guarantee** (M). Cover Plus drops (today only directly paid drops, `lib/guarantee.ts`
   `paidWith`); "fewer than 5 customers"; its conditions (once per business, ready-made offer,
   2+ places shared, no ignored warnings) in plain words wherever it's promised.
   **Lawyer:** wording.
8. **Reminder before Plus runs out** (S–M): 3 days before and on the last day, web push and a
   Today card, from the daily job.
9. **Plus page rewritten** (M): the drop, the case study (8 customers, ₦208,000), the owner's
   own results, the guarantee, 3 months first. `app/app/(shell)/plus/page.tsx`.
10. **"Bring them back" lists, Plus only** (M–L): not back in 60 days, birthdays this month,
    claimed but never came; one-tap WhatsApp from the owner's phone. `lib/clients.ts`, Customers;
    the server checks Plus.
11. **"Help from the founder on WhatsApp"** line on the Plus page (S).

### Part C: drop fixes

12. **A good card early** (S, changed 5 Dec 2026): announcing "best cards first" would make later
    visitors skip the drop, so the surprise stays. Two rules: at least one Rare or Legendary in the
    first 3 claims; the rest stay spread through the drop as today. The page never says what's gone.
    `private.build_deck()` and `lib/deck.ts`; the server still decides every card; keep the
    concurrency test. **Lawyer:** one sentence on how cards are dealt (free to claim, everyone gets a
    real reward).
13. **"Get a reward from {business}"** on the claim page for strangers (S). (Was "Free gift from {business}" until 12 Dec 2026: most rewards aren't fully free, and "gift" sounds like a parcel.)
14. **Results screen** (M): Plus drops shown as "Free drop" (`lib/report.ts`), booking money not
    counted (`get_drop_report_data()`), "Continued to WhatsApp" (`lib/dashboard.ts`); headline
    "You gave ₦X in gifts, they spent ₦Y".
15. **Future-drops tick on every page claim** (S).
16. **Poster QR results** in the drop report (S–M).
17. **Count "Share my Tikka" taps** (S).
18. **Share scripts** without WhatsApp/Notify me (`docs/share-scripts.md`) (S).

### Part D: trust and clean-up

19. **"ID checked by Tikka" badge** (M) on the business page (all 7 styles), booking sheet and pay
    page; the server answers yes/no only.
20. **Hide the simulated "just claimed" ticker and the Spark teasers** (S).
    `components/market/HomeBits.tsx`, `app/(market)/drops/page.tsx`, `components/dashboard/Nav.tsx`,
    Today, setup. Wait for other sessions' uncommitted work in `SimpleBuilder.tsx`,
    `StartFlow.tsx`, `Fields.tsx`.

### Part E: inactive accounts (last)

21. **Delete businesses that never set up or used Tikka** (M): make the list (no visits, no
    bookings, no setup) → founder approves → 14 days' notice → delete with their files, only on
    his yes. **Lawyer:** privacy policy's retention.

### Waiting on others

- **Lawyer:** items 1–2, 5b, 7, 12, 21.
- **Paystack:** item 1.

## Being looked at (not decided, added 9 Dec 2026)

### Products for service businesses

Many service businesses also sell things: salons sell hair, wigs and products; makeup artists sell
kits and lashes; photographers sell prints, frames and albums; spas sell oils and skincare. Today
they sell them by DM and a bank transfer, or with a payment link typed by hand. The idea: a
**Shop** section on the business page, paid through the payment links Tikka already has.

- **Why it fits:** it takes some of the goods money (Bumpa, Nile, Catlog's market) without
  fighting them head-on. Tikka stays the tool for service businesses; products are an extra on a
  page their customers already visit. Nothing new on the money side: a product sale is a payment
  link with an item on it, and Tikka's 3% fee applies as it does today.
- **Free or Tikka Plus (recommendation):** listing products and selling them is **free, up to 5
  products**, because every sale earns the fee and a paywall would stop the sales that pay it.
  **Tikka Plus** adds room for more products (say 50), stock counts ("2 left"), and product
  photos in collections, next to what Plus already gives: featured first in search, room for 60
  new photos a month, no "Made with Tikka", the loyalty card, the birthday list and the month's
  drop. To decide.
- **Keep it small at first:** pickup at the shop or "add it to my booking" only; the owner
  arranges delivery on WhatsApp if they offer it. No delivery fees, no stock syncing, no
  variants beyond a simple option list (size, colour), no product search on the marketplace yet.
- **Also works on Today:** a product sold at the counter is an "Add to bill" item, so it already
  lands in the client book and Money.
- **Logistics:** the business, never Tikka. Each product says "Pickup at {area}" or "Delivery
  arranged on WhatsApp"; a flat delivery fee per area can come later. Tikka never holds goods.
- **Other worries to settle first:** a refund rule for goods the business doesn't hand over (the
  business refunds; lawyer, see the FCCPC note in reports/Tikka strategy rethink.md); items not
  allowed (unregistered skincare and cosmetics that need NAFDAC, fake brand-name hair, anything
  regulated) added to acceptable use; stock held while someone pays so the last one isn't sold
  twice; product sales count towards the Paystack Starter limit.
- **Fee:** the same as everything else (3%, at least ₦200, at most ₦2,500, the owner chooses who
  pays). No higher rate for products: one fee is simpler, it's already in the range owners
  accept (Bumpa 1.5%, Selar 4% + ₦50), and prices stay frozen for 90 days.
- **Before building:** ask 10 owners in the pilot what they sell besides services and how they
  take the money now. Build only if at least half sell something regularly.

### Getting seen: the single best strategy

The research (reports/Tikka strategy rethink.md, plus how Fresha, Calendly, GlossGenius and
Bumpa grew) points to one strategy: **set up the pages of the most-followed service businesses
in one niche and one city for them, so every one of their customers books through Tikka and
sees it.**

- **Why this one:** a booking tool's best advert is its own link. Calendly grew to millions of
  users mostly because every booking showed the person booking where the page came from, with a
  "get your own" invitation. GlossGenius passed $1 billion in payments with no sales team, on
  word of mouth between professionals. Fresha's free software feeds a marketplace where customers
  see it. Paystack's founder built his first merchants' websites himself. For Tikka the same
  loop runs through the business page in an Instagram bio: one bridal makeup artist with 40,000
  followers puts Tikka in front of more people than any ad budget Tikka can afford, and her
  customers include other vendors (photographers, gele stylists) who work the same weddings.
- **How:**
  1. Pick the 50–100 most-followed bridal makeup artists, gele stylists and event photographers
     in Lagos (then Ibadan through existing relationships).
  2. Before they say yes, nothing of theirs goes online: build their page in the local demo
     ("Start a new business (demo)" in development, kept in memory, never public), record a
     20-second video or screenshots of it, and send that with one line ("I made you a booking
     page, want it live?").
  3. On a yes, a 20–30 minute call or visit: they sign up on their own phone (their account,
     because the ID check and the bank account must be theirs; never ask for a password), and
     fill it in from a WhatsApp message Tikka prepared with their prices, words and photos. Then
     the link goes in their bio and their first payment link goes to a real enquiry. Offer the
     first month of Tikka Plus free to the biggest names.
  - **Later, only after about 10 yeses the manual way:** "prepared pages": Tikka admin builds a
    hidden page (never public, never in search) and sends a one-time "Claim your page" link; the
    owner signs up through it and becomes its owner (`business_members` already has one owner per
    business, so it's a change of owner, done on the server).
  4. Ask each for one post or story when they go live ("Book me here now").
- **Make every customer-facing page a billboard (small build, do with it):** today "Made with
  Tikka" on the business page links to the homepage with nothing to count, and on receipts it
  isn't a link at all. Every page a customer sees (business page, booking pass, receipt, payment
  page, loyalty card) should end with "Made with Tikka · Get your own free page" linking to sign
  up with where it came from (`?from=page|pass|receipt|pay|card`), so sign-ups from the loop can
  be counted. Tikka Plus still removes it from the business page.
- **What it isn't:** not paid ads first (a small click-to-WhatsApp test comes later), not
  invites (they brought nobody), not the customer marketplace (it needs density first).
  Training schools stay the second channel because they bring new businesses in groups.
- **Number to watch:** sign-ups that came from a customer-facing page, and how many of the
  launched big names still have the link in their bio after 30 days.

## Rules when building

Batch everything and push once, when the founder says "Commit and push". `main` is production.
Nothing destructive on the production database without asking. No gambling words; ₦ always;
plain words for owners.

## Build steps (technical)

One step at a time. Each step: migration + database test first (next migration
`20261231…`, next test `112_…`), then `lib/` pure rules + unit tests, then the screens, then the
demo store mirrored. Each step ends with `pnpm test`, `pnpm test:db`, `pnpm typecheck`,
`pnpm lint` and a 375px check of every screen it touches. Nothing is pushed until the founder says
"Commit and push" after the last step.

Notes from the code (5 Dec 2026):
- Cards are dealt by `private.build_deck()` in SQL (`20261023180000_publishing.sql`, random by
  `private.crypto_random()`); `lib/deck.ts` `buildDeck()` is the demo's mirror.
- The guarantee runs in SQL (`publishing.sql`, ~line 480, `business_private.guarantee_used`) and
  is set at **10** redemptions on the paid level (`20261117140000_flat_pricing.sql`); the plan says 5.
- The free first drop is inserted at business creation (`20261023190000_card_setup.sql`,
  `drop_vouchers source 'signup'`, recreated in later versions of that function).
- Plus is `plus_prices` (`'monthly'`, 30 days), `buy_plus(p_business)`, `complete_payment()`
  adding `plus_days`; the month's drop is `drop_vouchers source 'plus'`.
- The fee is `private.customer_fee_kobo()` + `customer_fee_switch`; `pay_links.customer_fee_kobo`,
  `bookings.deposit_customer_fee_kobo`; `complete_pay_link()` / `complete_booking_deposit()`
  take `p_fee_kobo`.

### Step 0: get ready
- Wait until other sessions have committed `SimpleBuilder.tsx`, `StartFlow.tsx`, `Fields.tsx`,
  `SharePage.tsx`; run all checks once so we know they pass before we start.

### Step 1: the new fee (plan item 1)
- Migration `fee_choice`: `business_payments.fee_payer` (`'customer' | 'business'`, null means the
  business pays); `pay_links.fee_payer` and `bookings.deposit_fee_payer` copied when made, so a link
  keeps its rule; `private.tikka_fee_kobo(p_kobo)` = 3%, rounded to the naira, at least ₦200, at
  most ₦2,500; `set_fee_payer()` / `get_fee_payer()` (owner only).
- `pay_link_checkout()` / `booking_checkout()`: customer pays → Paystack amount = price + fee;
  business pays → amount = price. Both: `transaction_charge` = fee, `bearer: "account"`, so the
  subaccount receives price (customer pays) or price − fee (business pays). Return `fee_kobo`,
  `total_kobo`, `owner_gets_kobo`. `complete_*` check the exact total.
- Ledger: the bill is settled by the price; Money shows the fee as its own line ("Fee ₦300") when
  the business paid it, so "kept" is true.
- `customer_fee_switch` retired (old links keep what they stored). Old 1% columns stay for history.
- `lib/fees.ts`: `tikkaFeeKobo()`, `feeSplit(price, payer)`; new wording constants.
- Screens: `FeeChoice` (two big choices, nothing picked, "Until you choose, you pay it") in Get paid
  and Booking settings → Deposit; payment-link sheets show "Customer pays ₦X · you receive ₦Y";
  pay page, booking sheet (`/api/book-v2/price`), pass's Finish paying show the fee only when the
  customer pays it.
- Demo: `lib/paylinks-demo.ts`, the demo booking store.
- Paystack test mode: one payment each way; check the split lands as expected.

### Step 2: words and the owners' notice (items 2–3)
- Replace `KEEP_ALL` and every "You keep 100%" (`ForBusinesses.tsx`, `PaymentsTeaser.tsx`, Get paid,
  `content/help/get-paid.json`, `content/help/take-bookings-and-deposits.json`, FAQs, pricing).
- Terms, privacy, acceptable use: drafts marked for the lawyer, not changed live until cleared.
- Today and Get paid: "Payment fees changed" card with the switch, until "Got it"
  (`dismiss_teaser('fee_choice')`).

### Step 2b: the homepage becomes the business page (decided 5 Dec 2026)
- Business owners are who comes to usetikka.com now; customers come through a business's own link.
  So `/` shows the For businesses page with the new message ("Tikka turns the people who watch your
  posts into customers"), how drops work, the case study, Free vs Plus, sign up.
- `/business` shows exactly the same page (flyers already print it), with the canonical link set to
  `/` so search engines see one page; `#pricing` and `#faq` keep working on both.
- The customer homepage moves to `/find` (`/search` is already the results page) (search box, kinds of business, rows); the top bar has a
  "Find a business" button to it. Links that said "Tikka for businesses" point to `/`.
- Swap back when a city has about 50 active businesses.
- Files: `app/(site)/page.tsx`, `app/(site)/business/`, `app/(site)/find/`,
  `components/landing/ForBusinesses.tsx`, `components/home/HomeHeader.tsx`,
  `components/site/SiteChrome.tsx`, `app/(market)/layout.tsx`, `app/(auth)/layout.tsx`. New words for
  Free + Plus and the 3% fee.

### Step 3: Plus for 3 months (item 4)
- Migration: `plus_prices` row `('quarter', 2500000, 90)`; `buy_plus(p_business, p_plan default
  'monthly')`. **Built differently (my call, 5 Dec 2026, founder to confirm):** all 3 drops are given
  at payment (`plus_prices.drops`, trigger `private.plus_extra_drops()`) and can be run any time
  while Plus lasts; any not used run out when Plus ends. No daily job needed.
- Admin Prices edits both plans.
- Plus page: two choices, 3 months first ("₦25,000 for 3 months · 3 drops").

### Step 4: no free drops, no single drops or packs (items 5, 5b)
- Migration: business creation no longer inserts the `'signup'` voucher unless
  `app_settings.first_drop_free` (new, off) is on; /admin → Money switch.
- `buy_pack()` and single-drop payment refuse everyone; `publish_drop()` without a voucher answers
  `{kind: 'plus'}` for everyone (founding members too); `quote()` drops the founding path.
- `scripts/remove-free-drops.sql`: lists unused `'signup'` vouchers, then deletes them. **Run by
  hand on production only after the founder sees the list and says yes.**
- Demo: `lib/vouchers.ts`, `lib/pricing.ts`. Pricing, FAQs, help, welcome tour: drops come with Plus.

### Step 5: gift a month of Plus (item 6)
- `admin_gift_plus(p_business, p_days default 30)`: extends `plus_until`, gives that month's drop,
  logs who gave it. Button on `/admin/b/[slug]`.

### Step 6: the guarantee (item 7)
- Migration: the SQL check covers drops paid with a `'plus'` voucher; `guarantee_min_redemptions`
  = 5. Mirror in `lib/guarantee.ts` (`paidWith` includes Plus).
- One plain sentence with its conditions (`guaranteeTerms()`), shown in the builder's check step,
  the Plus page and the drop results.

### Step 7: Plus reminder (item 8)
- `plus_reminders()` (server only) + `plus_reminder_sent` (once per business per kind): 3 days
  before and on the last day; web push (`lib/plus-reminder.ts` wording) from `/api/cron/daily`;
  Today card when `plusDaysLeft()` ≤ 3.

### Step 8: the Plus page (item 9, 11)
- `app/app/(shell)/plus/page.tsx`: the drop first, the case study, the owner's last drop results
  (if any), the guarantee, 3 months first, then the extras, then "Help from Samuel on WhatsApp".

### Step 9: "Bring them back" (item 10)
- Pure rules in `lib/clients.ts`: `notBackSince(60)`, `birthdaysThisMonth()`, `claimedNeverCame()`;
  message wording in `lib/bring-back.ts`.
- Customers → "Bring them back" tab: each list with one-tap WhatsApp from the owner's phone. The
  server loads the lists only with Plus; without Plus a short pitch and "Get Plus".

### Step 10: a good card early (item 12) — after the lawyer confirms
- Migration: `private.build_deck()` keeps the spread shuffle, then, if positions 1–3 hold no Rare or
  Legendary, swaps the first one found into a random place among 1–3 (the append path unchanged).
  Nothing on the page says which cards are gone. Rule 1 holds: the browser still gets no deck. Keep
  the concurrency test; add a test that the first 3 always include a Rare or Legendary when the drop
  has one.
- `lib/deck.ts` mirrors it for the demo.

### Step 11: drop wording and claim sheet (items 13, 15)
- "Get a reward from {business}" on the claim page for visitors (was "Free gift", changed 12 Dec 2026).
- The future-drops tick on every page claim (claim sheet), saved as now.

### Step 12: drop results (items 14, 16, 17)
- `DropFee` gets `'plus'` ("With Tikka Plus"); `get_drop_report_data()` returns it and adds booking
  money from bookings made with the drop's Tikkas; `lib/dashboard.ts` label fixed; headline
  "You gave ₦X in gifts, they spent ₦Y".
- Each poster's QR scans and claims in the report.
- "Share my Tikka" taps recorded as link activity (rate-limited), shown in results.
- `docs/share-scripts.md` rewritten (item 18).

### Step 13: "ID checked by Tikka" badge (item 19)
- The public page data gets `id_checked` (true only for an approved ID; nothing else). One
  `IdCheckedBadge` used on all 7 page styles, the booking sheet and the pay page.

### Step 14: hide the pretend ticker and Spark (item 20)
- Switch them off in `lib/features.ts` (kept in code, easy to bring back).

### Step 15: inactive accounts (item 21) — after the lawyer
- `admin_inactive_businesses()`: no setup, no page visits, no bookings, no claims, older than 30 days.
  Founder approves the list; message them (14 days' notice); then `admin_delete_business()` with
  their files, **only on his yes**, logged.

### Step 16: finish
- Update `CLAUDE.md` and help content; all checks; the founder tries it on his phone; then one push
  when he says "Commit and push", and `supabase db push` for the migrations.
