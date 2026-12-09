# What Tikka is and what it has built (audit, 4 Dec 2026)

Sources are local files in `/Users/sarmueil/Desktop/tikka` (cited by path) and the founder's decision notes in `/Users/sarmueil/.claude/projects/-Users-sarmueil-Desktop-tikka/memory/` (cited as `memory/<file>`). Git history was read with `git log` (cited as "git log", with the commit hash). One warning that applies throughout: **migration file names carry made-up future dates** (for example `20261224140000_tikka_plus.sql` was built on 27 Nov 2026, and the newest is `20261230100000`). They show order, not when something was built. Real dates come from commits and docs.

Scale, for context: 134 database migrations, 111 database tests, 72 pages, 36 API routes and 23 help guides, built in 319 commits on `main` between 20 Oct and 4 Dec 2026 (46 days). 96 of those commits came on or after 25 Nov (counted with `ls supabase/migrations`, `ls supabase/tests`, `find app -name page.tsx`, `find app -name route.ts`, `ls content/help`, git log).

## 1. The original idea and how the direction changed (with dates)

### Takeaway
Tikka started (Oct 2026) as a **drops product**: limited batches of collectible offer cards ("Tikkas") claimed through WhatsApp, with the business page, QR poster and marketplace there only to support drops. In about six weeks it turned into a **free website, booking and deposits tool that also runs the owner's day** (Today, Money, Customers), with a customer-facing booking marketplace as the homepage, drops pushed to an "Offers near you" button, and a monthly plan (Tikka Plus) that now carries the drops. The turn was decided on 25 Nov and went live to every business on 26 Nov, but it had been building since 17–18 Nov, when bookings and deposits were added.

### Cited Findings

**The original idea (Oct 2026)**
- The first commit (20 Oct 2026) added a "tikka-build-pack" with the PRD and tech plan; the founder asked for the UI to be built first, on dummy data, from 20 Oct. — git log `e0156fb`; [memory/tikka-ui-first-workflow.md](memory/tikka-ui-first-workflow.md)
- The PRD's goal: "let the first 15–20 businesses (Lagos first) run real drops end to end … so we can test the kill criteria: a claim rate of 15–20%+, a meaningful share redeemed in store, and at least 3 of 10 businesses paying for their second drop." — [docs/PRD.md](docs/PRD.md) line 3
- The PRD's pitch: "drops turn people who see a business into customers who come in, and contacts it can follow up. The business page (a mini website), the permanent QR poster and the marketplace support drops; they aren't the headline." — [docs/PRD.md](docs/PRD.md) line 5
- The mechanic: a sealed card in the business's colour, "Tear to open", claim with WhatsApp, hold to open, flip to see a Thank-you, Rare or Legendary reward; the card lands in WhatsApp with a code to show at the counter; claimers have no account; Notify me; a drops marketplace with a live "just claimed" strip. — [docs/PRD.md](docs/PRD.md) Part A; [CLAUDE.md](CLAUDE.md) intro
- No subscription in version one: free first drop, then pay per drop. Tikka Studio (the founder's former agency, rebranded) shipped as `/studio` with no prices; Spark (an AI drop strategist) shipped only as "Coming soon" teasers. — [docs/PRD.md](docs/PRD.md) decisions table, B11, B12

**Timeline of the changes**
- 23–24 Oct: database, `claim_card()`, redemption, Notify me, WhatsApp webhook and sender, leads, drop dashboard, reviews, marketplace, card image, draft legal pages, pilot on Supabase's free plan. — git log (`a491eb7` to `29ddd38`)
- 26 Oct: Tikka Studio and the Spark teasers added. — git log `184d4ec`
- 5 Nov: help centre. 9 Nov: **page-claim mode**, "Let customers claim on the page while WhatsApp waits for Meta". — git log `876c826`; `git log -S TIKKA_CLAIM_MODE`
- 10 Nov: the business page gets a premium redesign and "every Book opens the booking sheet" (a sheet that only opened WhatsApp with a prefilled request; nothing stored or paid). — git log `9391f81`, `384afd6`; [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 2
- 16 Nov: the first real drop was published; the same day, portfolio collections were gated behind a paid drop. — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 0; git log `f7210c3`
- 17 Nov, revenue and product plan: new one-liner "Tikka fills your chairs: drops bring people in, deposits make sure they show up, and your page shows off your work." Flat drop pricing, the counter fix, a stronger Thank-you reward, and a "Coming soon: payments and deposits" teaser. — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) sections 0, 1, 3
- 18 Nov (34 commits in one day): bookings with free times, Get paid (bank account), pay links, deposits on bookings, and pilot controls in /admin. — git log `4453691` to `4a35c27`; [memory/tikka-payments-decisions.md](memory/tikka-payments-decisions.md)
- 19 Nov: "Copy: sell bookings and deposits as available everywhere"; the landing hero becomes "Your posts get views. Tikka turns them into customers who show up and pay." — git log `2bea709`, `4a60ef7`; [CLAUDE.md](CLAUDE.md)
- 21 Nov: onboarding reframed: "the card is your digital business card; the page comes before the first drop". — git log `54437ab`
- 22 Nov: the Photography page style; "the pilot focuses on beauty and photography". — git log `7e413a0`; [CLAUDE.md](CLAUDE.md)
- 23 Nov: ID verification before customer payments, after Paystack's business review. — git log `6bc523c`; [CLAUDE.md](CLAUDE.md)
- 24 Nov: free business cards (print kit, QR, scans). — git log `5ccea09` to `40da6ea`; [docs/BUSINESS_CARDS.md](docs/BUSINESS_CARDS.md)
- 23–25 Nov strategy conversation; **25 Nov the new direction**: "Tikka is a free website and booking tool for Nigerian service businesses: customers see the work, book a time and pay a deposit straight to the owner's bank, and the owner runs the day from Tikka. Drops by Tikka bring in new customers when the business wants them. Same product, different order." — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 2
- 25 Nov: drop fixes paused; the feature plan was agreed and building on demo data started the same day (stages 1–3: new setup, Today and tabs, the new booking sheet; then the client book, waitlist, money alerts, pay links, receipts, four more page styles). — [memory/direction-planning-pause.md](memory/direction-planning-pause.md); git log `03e486e` to `298bc8c`
- 26 Nov: the new direction merged to `main` and went live (`fe3462d`); **every business** moved to the new tabs (Today · Calendar · Customers · Money · More), no opt-in. The homepage became a customer search ("Book local beauty and photo services"), with "For businesses" as its own page and drops behind "Offers near you" / "Check for drops". — [memory/new-direction-no-merge.md](memory/new-direction-no-merge.md); [memory/new-direction-everyone-switches.md](memory/new-direction-everyone-switches.md); [memory/customer-first-homepage.md](memory/customer-first-homepage.md); [docs/HOMEPAGE_PLAN.md](docs/HOMEPAGE_PLAN.md)
- 26 Nov: content studios added to the target market. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 3
- 27 Nov: Tikka Plus (₦10,000 a month), collections made free for everyone, pilot tools (active-business count, invites). — git log `6f13e68`, `fda1772`, `094ccac`
- 28–29 Nov: exact prices only (no "From"), services in groups, "Simpler money" steps 1 and 2a, admin in tabs with a day log, "Today made simple". — git log `ab7895b` to `fdaabf8`; [CLAUDE.md](CLAUDE.md)
- 30 Nov: reviews from bookings; page-visit counts. 1 Dec: no-show protection, deposits start on ID approval, a ₦8,000-a-month fee cap, PostHog analytics. — git log `25fb1d4`, `e13ea76`
- 3 Dec: customers pay the fee (5%, max ₦3,000); every page style becomes a full site; Plus round two (drops come with Plus). — git log `a8856bc`, `ef17b14`, `73036c1`
- 4 Dec: ₦150 minimum customer fee; the invite card hidden in favour of a partner programme and a Student Launch Programme (neither built); "one name per customer". — git log `4d816d4`, `fad22c5`, `d245edf`; [memory/growth-partners-not-referrals.md](memory/growth-partners-not-referrals.md)

**Why the direction changed (the founder's own reasons)**
- "Most businesses that contact us come for the free website, not drops. Owners didn't understand 'drop'." — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 1
- "The website sells: a customer who booked her for makeup saw hair installation on her Tikka page and paid for both." — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 1
- Deposits: "businesses are asking for it unprompted." — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 5
- The 17 Nov plan had already named the fallback: "Everything low: drops aren't the painkiller. Test bookings with deposits (Tikka Plus) as the pivot: 'Bumpa for service businesses'." — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 0, kill test
- The founder's rule for plans: "a real problem, a solution already proven elsewhere (Fresha, Booksy, Pixieset, Bumpa), built properly for an underserved market." — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 2

**How the one-line description changed**
| Date | Line | Source |
|---|---|---|
| Oct (PRD v1) | "Drops turn people who see a business into customers who come in" | [docs/PRD.md](docs/PRD.md) |
| 17 Nov | "Tikka fills your chairs: drops bring people in, deposits make sure they show up, and your page shows off your work." | [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) |
| 19 Nov | "Your posts get views. Tikka turns them into customers who show up and pay." | [CLAUDE.md](CLAUDE.md) |
| 25 Nov | "A free website and booking tool for Nigerian service businesses … Drops by Tikka bring in new customers" | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) |
| 26 Nov | Homepage: "Book local beauty and photo services"; For businesses: "Turn 'How much?' into a paid booking" | [memory/customer-first-homepage.md](memory/customer-first-homepage.md) |
| 4 Dec (live) | For businesses sections: "A website people book from, free", "No-shows stop costing you", "Know who's coming and what you made", "Every customer, one list" | `components/landing/ForBusinesses.tsx`, `components/home/` |

**Target market changes**
- PRD v1: any business, Lagos first; drop templates cover many categories including food and education. — [docs/PRD.md](docs/PRD.md); [docs/drop-templates.md](docs/drop-templates.md)
- 17 Nov: "salons, spas, barbers, clinics, fitness, food". — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 0
- 22 Nov: beauty and photography. 25 Nov: the "Look good and celebrate" mega-niche (hair, makeup, nails, lashes, barbers, spas, bridal, gele, photographers, videographers), plus content studios from 26 Nov; "one person or a lean team"; restaurants "drops only"; product sellers "not ours". — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) sections 3 and 12

### Inferences
- The pivot was driven by what owners asked for (a website and deposits) and by weak drop understanding, not by the kill test. The kill test needed 10 finished drops and only 2 businesses had run one by 25 Nov.
- The product now carries two identities. "Tikka" is both the company and the collectible card, while the new direction tells staff not to say "drop" or "Tikka" when explaining it to owners ([docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 9), and customer posts shouldn't mention Tikka ([memory/customer-copy-no-tikka.md](memory/customer-copy-no-tikka.md)).
- The direction changed four times in about 18 days (17, 19, 25 and 26 Nov), each time with copy rewrites across the site and help.

### Gaps
- The strategy artifacts linked from [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) (claude.ai docs: strategy, core offer, onboarding playbook, investor Q&As) and the "Tikka pilot: 200 active businesses" doc are not in the repo, so I could not read them.
- No pre-October history: the repo starts on 20 Oct 2026, so when the drops idea was first conceived and tested is not recorded locally.

## 2. Full feature inventory, grouped by job

### Takeaway
Tikka has built close to a full vertical suite: a drops engine, a branded website with six styles, a booking system with deposits, a payments layer with ID checks, a counter and day-running ledger, a client book, a customer marketplace, business cards, an agency site and a full admin. Almost all of it runs on the real database for real accounts. The main things dormant or demo-only are everything that needs Meta (WhatsApp claiming and Tikka's own WhatsApp messages), Spark, a few dev-only tools, and the drops marketplace's simulated ticker. Several items planned on 25 Nov were never built (gift cards, packages, loyalty, insights, reply to reviews, importing customers, repeat bookings, Orders, staff calendars).

### Cited Findings
Status key: **Real** = live for real accounts on Supabase. **Dormant** = built but switched off or waiting on an outside party. **Demo/dev** = demo store or development only. **Teaser** = "coming soon" only. **Not built** = planned, no code found. Complexity is my judgement from the number of rules, tables and screens described in [CLAUDE.md](CLAUDE.md) (Low / Medium / High).

**A. Get customers**
| Feature | For | Complexity | Status | Source |
|---|---|---|---|---|
| Drops: builder (goal, ready-made offers, three tiers, card look), deck and `claim_card()`, claim page (sealed, tear, hold, flip), card page, card image, guarantee, "Run it again", results report | Owner, claimers | High (the original core; atomic deck, server-only cards) | Real | [CLAUDE.md](CLAUDE.md); [docs/PRD.md](docs/PRD.md) A1–A2, B5–B6 |
| 36 ready-made offers per category and goal, including photography | Owner | Medium | Real | [docs/drop-templates.md](docs/drop-templates.md); [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) item 5 |
| Claiming through WhatsApp (webhook, card sent with code, expiry and visit reminders, thank-you with next-visit Tikka, STOP) | Claimers | High | **Dormant**: page-claim mode since 9 Nov; claims are typed numbers, "Unverified", and Tikka never messages them | [CLAUDE.md](CLAUDE.md) page-claim paragraph; [docs/LAUNCH.md](docs/LAUNCH.md) env table |
| Page-claim bridge: typed number, the 6-digit WhatsApp check at the counter, one used Tikka per WhatsApp per drop, optional Turnstile | Claimers, staff | High | Real (the live path) | [CLAUDE.md](CLAUDE.md); [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) item 1 |
| Notify me and drop-live alerts | Customers | Medium | **Dormant** (Notify me closed in page-claim mode; template awaits Meta) | [CLAUDE.md](CLAUDE.md) |
| Permanent QR poster `/q/[code]` and poster print kit | Owner | Medium | Real | [docs/PRD.md](docs/PRD.md) A7 |
| Drops marketplace `/drops` (featured carousel, live strip) | Customers | Medium | Real, but the "just claimed" ticker is simulated and fixes are parked | [docs/ROADMAP.md](docs/ROADMAP.md) 6.6 |
| Customer homepage search (what, where, when), results, listing pages `/book/[slug]`, map | Customers | High | Real; lists only businesses with bookings on | [docs/HOMEPAGE_PLAN.md](docs/HOMEPAGE_PLAN.md); git log `55665e6`, `a175ef0` |
| Business cards (4 styles, print kit, permanent QR, scan counts, "Business card" source) | Owner | Medium-High | Real, free | [docs/BUSINESS_CARDS.md](docs/BUSINESS_CARDS.md) |
| "Tell your customers" status and Instagram images | Owner | Low | Real | [CLAUDE.md](CLAUDE.md) pilot tools |
| Page-visit counts, 14-day strip, Monday digest push | Owner | Medium | Real | [CLAUDE.md](CLAUDE.md) page visits |
| Invites ("Get Plus free: invite a business") | Owner | Medium | Built, **hidden 4 Dec** (nobody joined through one) | [CLAUDE.md](CLAUDE.md); `app/app/(shell)/plus/page.tsx` |
| Status video (59-second explainer) | Tikka marketing | Medium | Dev-only page | [docs/STATUS_VIDEO.md](docs/STATUS_VIDEO.md) |
| Spark (AI drop strategist) | Owner | n/a | **Teaser** only (still in settings, drop pages, admin) | [docs/PRD.md](docs/PRD.md) B12; grep of `app/` |

**B. Take bookings**
| Feature | For | Complexity | Status | Source |
|---|---|---|---|---|
| Free-time calendar (capacity, service lengths, notice, reach, blocks), booking pass `/bk/[token]`, owner move, cancel, add | Owner, customers | High | Real | [docs/BOOKINGS.md](docs/BOOKINGS.md); [CLAUDE.md](CLAUDE.md) |
| New booking sheet: options, extras, home service with travel fee, event days, per-person pricing, up to 3 questions per service, booking rules, customer move or cancel from the pass (24 h) | Customers | High | Real (built on demo 25 Nov, moved to the database 26 Nov) | [CLAUDE.md](CLAUDE.md) Stage 3; git log `fbeaedd` |
| Waitlist for full days | Customers, owner | Medium | Real | git log `f2ce843` |
| Gap time between bookings | Owner | Medium | Real | [CLAUDE.md](CLAUDE.md) |
| Exact prices only; services in groups (up to 100) | Owner | Medium | Real | [memory/agreed-price-covers-variable.md](memory/agreed-price-covers-variable.md) |
| No-show protection (pay in full after 2 missed bookings in 12 months, forgive) | Owner | Medium | Real | [memory/no-show-and-analytics-decisions.md](memory/no-show-and-analytics-decisions.md) |
| Booking from a Tikka; "Book them in" for a Tikka; BK codes at the counter | Owner, claimers | Medium | Real | [CLAUDE.md](CLAUDE.md) |
| Booking alerts and tomorrow's 18:00 reminder (web push) | Owner | Medium | Real; needs VAPID keys | [CLAUDE.md](CLAUDE.md) |
| Staff calendars, front desk, branches | Bigger salons | High | **Not built** (version 2) | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12 |
| Repeat bookings, Orders (tailors, cakes, aso ebi group orders) | Owner | High | **Not built** | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12 |

**C. Take money**
| Feature | For | Complexity | Status | Source |
|---|---|---|---|---|
| Get paid: bank account via Paystack subaccount, ID verification (KYC queue in admin) | Owner | High | Real; per-business admin approval; grace for early businesses ends 8 Dec 2026 | [CLAUDE.md](CLAUDE.md) Get paid, ID verification |
| Payment links `/pay/[token]` | Owner, customers | Medium | Real | [CLAUDE.md](CLAUDE.md) |
| Deposits on bookings (10-minute hold, split payment) | Owner, customers | High | Real; starts only once ID is approved and a bank account is in | [CLAUDE.md](CLAUDE.md); [memory/no-show-and-analytics-decisions.md](memory/no-show-and-analytics-decisions.md) |
| Customer service fee (5%, min ₦150, max ₦3,000) behind an admin switch | Customers pay | Medium | Real; to be switched on from 4 Dec after a live ₦1,000 test | [memory/customer-pays-fee.md](memory/customer-pays-fee.md) |
| Receipts `/r/[token]` | Owner, customers | Medium | Real | git log `09cfbc9` |
| Gift Tikka, packages, message credits | Owner | Medium | **Not built** (no code found) | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12 |
| Paystack Starter ₦8,000,000 lifetime tracker | Tikka admin | Low | Real | [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) 5.6–5.7 |

**D. Run the day**
| Feature | For | Complexity | Status | Source |
|---|---|---|---|---|
| Today: one plain card, "Your day", "People who owe you", "End of day", "They're here", "Take ₦X", "Add to bill", New sale | Owner | High (rewritten three times, 25, 28, 29 Nov) | Real | [CLAUDE.md](CLAUDE.md) "Today made simple"; git log `ef8a970` |
| Ledger: sales, part payments, balances owed, Change total, Remove | Owner | High | Real | [CLAUDE.md](CLAUDE.md) "Simpler money" |
| Money: in, spent, kept; expenses and regular costs; payment links list | Owner | Medium | Real | [CLAUDE.md](CLAUDE.md); git log `55665e6` |
| Money alerts: 20:00 "Anything you spent today?", Sunday 19:00 week summary | Owner | Medium | Real; needs VAPID keys | git log `bf5871c` |
| Calendar tab (month, one money line per booking, More) | Owner, staff | Medium | Real | [CLAUDE.md](CLAUDE.md) step 2a |
| Counter screen `/app/redeem`, staff logins (never see numbers), Give more time, "What did they spend?" | Owner, staff | High | Real | [CLAUDE.md](CLAUDE.md) |
| Insights (best services, busiest days), works on bad network | Owner | Medium | **Not built** (no code found) | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12 |

**E. Keep customers**
| Feature | For | Complexity | Status | Source |
|---|---|---|---|---|
| Client book (Customers): one customer per WhatsApp number, visits, spend, owed, no-shows, notes, birthdays, one saved name | Owner | High | Real | [CLAUDE.md](CLAUDE.md) client book, "One name per customer" |
| Leads, "Message today", CSV export, visit plans, "Ask for a review" | Owner | Medium | Real | [CLAUDE.md](CLAUDE.md) |
| Reviews (from redeemed Tikkas and Arrived bookings), reporting, shown on page | Owner, customers | Medium | Real | [CLAUDE.md](CLAUDE.md) |
| New-lead web push alerts | Owner | Medium | Real; needs VAPID keys | [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) item 9 |
| Owner's daily WhatsApp summary | Owner | Medium | **Dormant**: queued as a template awaiting Meta | [CLAUDE.md](CLAUDE.md) |
| Loyalty, reply to reviews, moving in (import from notebook or contacts), automatic win-back | Owner | Medium | **Not built** (no code found) | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12 |

**F. Look good**
| Feature | For | Complexity | Status | Source |
|---|---|---|---|---|
| Business page `/[slug]` (services, prices, photos, reviews, FAQs, team, hours, drop band) | Owner, customers | High | Real, free | [docs/PRD.md](docs/PRD.md) |
| Six page styles: Editorial, Photography/Gallery, Luxe, Soft studio, Minimal portfolio, Film; each a full site with collection pages since 3 Dec; full-screen preview | Owner | High | Real, free | [CLAUDE.md](CLAUDE.md); git log `ef17b14` |
| Portfolio and collections (free since 27 Nov; 20 photos and 3 videos free; more with Plus), Bunny video hosting | Owner | High | Real | [CLAUDE.md](CLAUDE.md) |
| Own web address (manual request), no "Made with Tikka" | Plus members | Low | Real (manual for domains) | [CLAUDE.md](CLAUDE.md) Tikka Plus |

**G. Tikka admin and platform**
| Feature | For | Complexity | Status | Source |
|---|---|---|---|---|
| /admin in tabs: Overview "Needs you now", Businesses with a page each and a day log, Money (customer payments, Starter limit, drop payments, prices, Plus, fee switch), To review (ID checks, reports, privacy requests), Growth (launch week, active businesses, Studio enquiries, marketplace pins, counter checks, early access) | Tikka team | High | Real | [CLAUDE.md](CLAUDE.md) "Tikka admin in tabs" |
| Privacy requests: look up and forget a person | Tikka team | Medium | Real | [CLAUDE.md](CLAUDE.md) |
| PostHog analytics and error tracking (dashboard only), recordings off until the lawyer clears them | Tikka team | Medium | Real if the key is set | [memory/no-show-and-analytics-decisions.md](memory/no-show-and-analytics-decisions.md) |
| Help centre (23 guides) | Owners, staff | Medium | Real | `content/help/` |
| Tikka Studio `/studio` (agency: websites, WhatsApp systems, ads and content, drops run for you; enquiry form; no prices) | Businesses wanting it done for them | Medium | Real | [docs/PRD.md](docs/PRD.md) B11 |
| Demo business, "Start a new business (demo)", test phone, dev-only pages | Tikka team | Medium | Demo/dev only | [CLAUDE.md](CLAUDE.md) |

### Inferences
- The drop engine is the most complex and most rule-heavy part (9 of CLAUDE.md's 13 "rules that must never break" are about drops), yet in page-claim mode its WhatsApp half has never run in production.
- The day-running and money side (Today, ledger, Money, Calendar) is the area most rewritten in the shortest time (25, 28 and 29 Nov), which suggests the design wasn't settled by owner testing before it was built.
- Of the 25 Nov plan's eight feature groups, "Website", "Bookings", "Daily records", "Money" and "Customers" are largely built; "Payments extras" (gifts, packages) and the depth items (loyalty, insights, import) are not; the marketplace, planned last, was built first.

### Gaps
- Whether "Not built" items exist under other names: I checked by keyword search of `lib/` and `components/` (loyalty, insight, gift, package) and found nothing that matches the planned features, but a fuller code read could confirm.
- Feature usage: PostHog went in on 1 Dec, so there is no recorded usage per feature yet, even though the 25 Nov plan said "every feature records how often it's used from day one" ([docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12).

## 3. How Tikka earns today, and every pricing decision with its date

### Takeaway
Today Tikka can earn from four places: (1) **the customer's service fee** on online deposits and payment links (5%, at least ₦150, at most ₦3,000, from 4 Dec); (2) **Tikka Plus** at ₦10,000 a month, which now also carries drops for non-founding businesses; (3) **extra drops** at ₦5,000 for Plus members, and single drops and packs for founding members only; (4) **Tikka Studio** by quote. The payment fee has changed three times in 16 days and the drop price model twice. The only real revenue evidence in the files is small: 14 real payments worth ₦197,000, on which the old 1% earned Tikka about ₦1,970.

### Cited Findings

**Pricing decisions in date order**
| Date | Decision | Source |
|---|---|---|
| Oct (PRD v1, as built) | Free first drop (up to 200 Tikkas), then pay per drop by size: Small 300 Tikkas ₦5,000, Medium 1,000 ₦10,000, Large 3,000 ₦20,000; packs Small×3 ₦12,000, Medium×3 ₦25,000; founding price equal to public in practice | [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 2 |
| 16 Nov | A paid drop opens portfolio collections | git log `f7210c3`, `87251c0` |
| 17 Nov | Flat price: ₦10,000 per drop (founding ₦5,000) up to 1,000 Tikkas; season pack of 3 ₦25,000 (founding ₦12,000); first 20 businesses keep founding prices for life; guarantee: fewer than 10 redemptions earns a free drop | [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 1; [docs/PRD.md](docs/PRD.md) decisions |
| 17 Nov | Studio setup package "about ₦50,000–150,000" ("We set up your page and run your first two drops") and a monthly retainer, as owner sales tasks; Plus pencilled at ₦10,000–15,000 a month, LATER | [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) sections 4, 7 |
| 18 Nov | Payments: Paystack's fee + 1% to Tikka; the business bears Paystack's fee; "You only pay when you get paid"; Tikka never refunds; per-business max per payment (default ₦20,000) | [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) 5.1–5.2; [memory/tikka-payments-decisions.md](memory/tikka-payments-decisions.md) |
| 24 Nov | Founding members pay the standard price (₦10,000 / ₦25,000) | git log `54bd9bb`; [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 6 |
| 24 Nov | Business cards free; no printing; not added to the drop fee; drop price stays ₦10,000 or less | [memory/business-cards-free.md](memory/business-cards-free.md) |
| 25 Nov | "No subscriptions"; free forever: website (any style), bookings, deposits, pay links, customer list, reviews; 1% of payments "the main income"; drops ₦10,000 / ₦25,000 for 3; a Plus *bundle* of about ₦6,000 for 30 days or ₦15,000 for 90; message credits (e.g. ₦2,000 for 100); later marketplace fees; "Not building: … subscriptions with saved cards" | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) sections 5, 6 |
| 25 Nov | "A drop is only a drop": paying for one no longer opens collections | [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12 |
| 27 Nov | Tikka Plus ₦10,000 a month, 30 days, no auto-renew; featured first in search, more photo room, no "Made with Tikka", own web address on request, one drop a month; collections free for everyone | [memory/tikka-plus-decisions.md](memory/tikka-plus-decisions.md); [CLAUDE.md](CLAUDE.md) |
| 1 Dec | Tikka's 1% capped at ₦8,000 a month per business | [memory/no-show-and-analytics-decisions.md](memory/no-show-and-analytics-decisions.md) |
| 3 Dec | The customer pays a 5% fee, max ₦3,000; the business keeps 100% (copied from competitor Bookwik; ₦2,000 cap rejected); lawyer OK'd by phone | [memory/customer-pays-fee.md](memory/customer-pays-fee.md) |
| 3 Dec | Plus round two: 60 new uploads a month, up to 300; single drops and packs sold only to founding members at ₦5,000 / ₦12,000; everyone else gets drops through Plus; extra drop that month ₦5,000; without Plus, publishing a drop (after the free first one) opens "Get Tikka Plus to publish" | [memory/tikka-plus-decisions.md](memory/tikka-plus-decisions.md); [CLAUDE.md](CLAUDE.md) |
| 4 Dec | Customer fee minimum ₦150 (so a ₦1,000 deposit costs the customer ₦150) | [memory/customer-pays-fee.md](memory/customer-pays-fee.md) |

**What the live "For businesses" pricing says (4 Dec)**
- Two cards: **Free** ("₦0 forever": website, online booking, no-show protection, daily tools, customer list, showing up in Tikka search) and **Tikka Plus** (top of search, a drop every month with cheaper extras, 60 new photos a month, no "Made with Tikka"). Bold line: "You keep 100% of every payment." Small print: customer service fee; "Your first drop is free, and every month of Tikka Plus includes another"; own web address → "Talk to us" linking to `/studio/contact`. — `components/landing/ForBusinesses.tsx`; `lib/plus.ts` `PLUS_FEATURES`; `lib/fees.ts`

**Studio and the Student Launch Pack**
- Studio has no prices or checkout; every enquiry starts with a free audit, then a quote. — [docs/PRD.md](docs/PRD.md) B11
- The founder has twice deferred deciding which Studio services to offer and at what discount (27 Nov, 2 Dec); "Studio's page only shows ads, not logos". — [memory/todo-studio-links.md](memory/todo-studio-links.md)
- The "Student Launch Pack sold to schools" appears only in the sibling research report, as "side income". The memory note says the Student Launch Programme and partner programme are "not built or written up in the repo yet". — [reports/Tikka monetization and trust.md](reports/Tikka%20monetization%20and%20trust.md) model table; [memory/growth-partners-not-referrals.md](memory/growth-partners-not-referrals.md)

**Revenue evidence and projections**
- "On 14 real payments (₦197,000) Tikka would keep ~₦5,350 vs ₦1,970" under the new customer fee versus the old 1%. — [memory/customer-pays-fee.md](memory/customer-pays-fee.md)
- About ₦150,000 went through Tikka pay links for the first business by 25 Nov; she planned to run a paid ₦10,000 drop in December. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 1
- Projections (labelled "working assumptions"): ₦2,000 / ₦3,800 / ₦7,600 per active business a month; ₦3.8 million a month at 1,000 active businesses; break-even around 500. These assumed 1% of payments, which has since been replaced. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 7
- The sibling report estimates that under the 5%/₦150 fee Tikka keeps about ₦3 on a ₦3,000 deposit and ₦242 on a ₦10,000 deposit after Paystack. — [reports/Tikka monetization and trust.md](reports/Tikka%20monetization%20and%20trust.md)

### Inferences
- Earnings moved from the business (drop fees, then 1%) to the customer (5% fee) and to a subscription (Plus), the opposite of the 25 Nov plan, which said no subscriptions and 1% as the main income.
- Drops are now effectively a Plus feature for anyone who isn't a founding member. The ₦10,000 single drop the founding business planned for December is still allowed for her (founding), but a new business can't buy one.
- Plus's value rests on "top of search" and the monthly drop. Both depend on traffic (marketplace visitors, drop claimers) that the files show no evidence of yet.

### Gaps
- No figure in the files for drop payments collected, Plus months sold, or Studio revenue to date.
- Paystack's actual rate for Tikka is not confirmed in the files (the sibling report flags this).
- No written details of the partner programme or Student Launch Programme (price, who buys, what's in it).

## 4. The pilot, targets, active businesses, partners, and evidence of traction or problems

### Takeaway
The pilot is very small: about 3 weeks in on 25 Nov there were 2 businesses that had run a drop, 2 Verified, about 13 in the pipeline; by 4 Dec the founder planned to message "the 2 active businesses". The target is 200 active businesses, with a strict definition (photos, a priced service, bookings on, the link in bio and a real customer booking in the last 14 days). One drop produced a strong result (8 new customers, about ₦208,000 recorded) and one a weak one. Recurring problems: WhatsApp has never been verified, so claims run in page-claim mode; Paystack forced ID checks and holds payouts to unverified subaccounts; the business runs on Paystack's Starter account (₦8,000,000 lifetime) until CAC registration; invites brought in nobody.

### Cited Findings

**Targets and definitions**
- PRD v1: 15–20 businesses, Lagos first; kill criteria above. — [docs/PRD.md](docs/PRD.md) line 3
- Kill test (17 Nov), judged after 10 businesses finish their free drop: claim rate 20%+, visit rate 30%+, ₦ brought in more than 5× the drop price, 3 of 10 pay for a second drop within 30 days, 30%+ tap "Get early access" on payments. — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 0
- 8-week scoreboard every Friday (from 25 Nov): pages live, businesses with deposits on, money through Tikka, businesses that took a booking or payment, drop-offs at the deposit step, pages set up without help, paid drops, where each business came from. "Raise only after 8 weeks of these going up." Pitch 30 beauty and photography businesses. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 10
- 27 Nov: the "Tikka pilot: 200 active businesses" plan; an **active business** has 3+ photos and a priced service, bookings on, its Tikka link in its bio (ticked by Tikka admin after looking) and a real customer booking (page or Tikka, not owner-added, not cancelled) in the last 14 days. — [CLAUDE.md](CLAUDE.md) pilot tools
- Owner-added bookings, including those for a Tikka, don't count towards "active" (from 30 Nov). — [CLAUDE.md](CLAUDE.md) "Book them in for a Tikka"

**Traction**
- First drop (published 16 Nov), first day: about 80 views on the owner's post → about 65 opened (81%) → 6 claimed (9%). — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 0
- First business (makeup artist, founding member), drop ended 23 Nov: 21 claims of 50, 8 came in (all new customers), about ₦208,000 recorded in 6 days (₦143,000 typed at the counter + ₦65,000 by pay link), rewards cost about ₦35,000; about ₦150,000 through pay links overall. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 1
- Second business (Divora Beauty, Apete, Ibadan): 3 claims after 3 days; "weak offer … and little sharing". — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 1
- 26 Nov merge notes: "All six active businesses have it to do" (an older, looser sense of "active"). — [docs/DB_MOVE.md](docs/DB_MOVE.md)
- 4 Dec: plan to switch the fee on and then "the user messages the 2 active businesses"; 14 real payments totalling ₦197,000 compared. — [memory/customer-pays-fee.md](memory/customer-pays-fee.md)
- Invites: hidden 4 Dec because "nobody had joined through one". — [CLAUDE.md](CLAUDE.md) pilot tools
- Marketplace: "parked until it gets busier" (20 Nov); live numbers on the homepage wait "until they're big enough to impress. For now they would show single figures." — [docs/ROADMAP.md](docs/ROADMAP.md) 6.6; [docs/HOMEPAGE_PLAN.md](docs/HOMEPAGE_PLAN.md) section 2

**Growth plans**
- Partner programme (training schools, facilities, people who know many businesses) and the Tikka Student Launch Programme replace business-to-business invites; "Neither is built or written up in the repo yet." — [memory/growth-partners-not-referrals.md](memory/growth-partners-not-referrals.md)
- "Partner programme" was listed as *out of version one* in the PRD. — [docs/PRD.md](docs/PRD.md) "Out of version one"
- Open item: "Who owns sales and onboarding (the team isn't carrying it; the founder is)." — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 11
- Investor practice Q&A (25 Nov) weak points: "traction, money per business, how we get businesses, retention, the length of the feature list and who owns sales." — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12

**Problems and outside blockers**
- WhatsApp: page-claim mode since 9 Nov "while Tikka's WhatsApp number waits for Meta's business verification"; Notify me closed; Tikka's card, reminders, thank-yous, daily summary and drop-live alerts wait on Meta templates; the roadmap's Meta step (0.1) is still unticked. — [CLAUDE.md](CLAUDE.md); [docs/LAUNCH.md](docs/LAUNCH.md); [docs/ROADMAP.md](docs/ROADMAP.md)
- Paystack: Starter account (no CAC), ₦8,000,000 lifetime collection limit counting full payments; refunds would come from Tikka's balance, hence "Tikka never refunds". — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) 5.2, 5.6
- 20 Nov: "both pilot subaccounts were Unverified and holding a payout". — [docs/LAUNCH.md](docs/LAUNCH.md) section 4
- 23 Nov: ID verification required after Paystack's business review; businesses that took payments keep them until 8 Dec 2026, then pause until approved. — [CLAUDE.md](CLAUDE.md) ID verification
- Legal: privacy and terms cleared 10 Nov (interim); the registered address waits on CAC; recent fee and drop-pricing changes to the terms "should" go to the lawyer. — [CLAUDE.md](CLAUDE.md); [memory/tikka-plus-decisions.md](memory/tikka-plus-decisions.md); [memory/customer-pays-fee.md](memory/customer-pays-fee.md)
- Owners didn't understand "drop"; strangers in WhatsApp groups don't understand the claim-link wording ("A Tikka from {business} … Tear it open"). — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) sections 1, 11
- Mobile quality: the founder was "frustrated, 'I've mentioned this so many times'" about phone layouts breaking (16 Nov); an iPhone Safari crash in production (10 Nov). — [memory/tikka-mobile-first.md](memory/tikka-mobile-first.md)

**Testing before building**
- The journeys doc said clickable prototypes of setup and Today would be "shown to the makeup artist and Divora before anything is built", and a test script for 3–5 owners was written. — [docs/OWNER_JOURNEYS.md](docs/OWNER_JOURNEYS.md) "Next"; [docs/PROTOTYPE_TEST.md](docs/PROTOTYPE_TEST.md)
- The prototype commits and stage 1 of the build are both dated 25 Nov, and the merge to production was 26 Nov. — git log `42ccddd`, `03e486e`, `fe3462d`

### Inferences
- The kill test was never reached (it needed 10 finished drops; there were 2), so drops were neither proven nor disproven; the pivot rests on qualitative signals (what owners asked for).
- With a strict definition, 2 active businesses against a target of 200 means the pilot is at about 1% of target, a week or so after the target was set.
- The prototype test was very likely skipped or compressed to hours: code started the day the prototype was made and shipped to all businesses the next day. I found no notes from test sessions.
- Several outside blockers (Meta, CAC, Paystack upgrade) sit on the founder, who is also the only person doing sales; building has continued at high speed in the meantime.

### Gaps
- No session notes or results from [docs/PROTOTYPE_TEST.md](docs/PROTOTYPE_TEST.md) were found in the repo.
- No count of signed-up businesses, pages live, bookings taken, or deposits on as of 4 Dec in local files (the scoreboard values aren't recorded here).
- Where Meta verification stands as of 4 Dec isn't stated beyond "waits".
- Whether the first business ran her December paid drop is not recorded.

## 5. Honest read: where it's spread thin, scope creep, contradictions, and the one job it does best

### Takeaway
Tikka has built a product sized for hundreds of businesses and a team, for about 2 active businesses and a founder doing sales alone. It is two products sharing one name (a gamified drops engine and a bookings-and-payments suite), with a third and fourth bolted on (an agency and a customer marketplace). Pricing and positioning have flipped often enough that the docs, terms and copy contradict each other. The job with the most repeated real evidence is narrow: **a free page that turns an Instagram "How much?" into a priced booking with money paid straight to the owner's bank.** Drops have one strong result behind them, but they are the least understood part and run in a crippled mode.

### Cited Findings (the contradictions, each with its sources)
1. **"No subscription" vs Tikka Plus.** 25 Nov: "Free to start, no subscription" is listed as a differentiator, and "Not building: … subscriptions with saved cards". Two days later, Plus at ₦10,000 a month; on 3 Dec drops moved into it. (Plus has no saved card or auto-renew, so it may be read as a "bundle", but the copy says "a month. Stop any time.") — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) sections 4, 5, 6; [memory/tikka-plus-decisions.md](memory/tikka-plus-decisions.md); `components/landing/ForBusinesses.tsx`
2. **"A drop is only a drop" vs drops bundled into Plus.** 25 Nov: paying for a drop "no longer opens … anything else". 3 Dec: drops are a Plus benefit and non-founding businesses can't buy a single drop. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12; [memory/tikka-plus-decisions.md](memory/tikka-plus-decisions.md)
3. **Founding prices flip-flop.** 17 Nov: founding ₦5,000 / ₦12,000 for life. 24 Nov: founding members pay the standard price, and the terms "still promise founding prices; reword at the next legal update". 3 Dec: single drops and packs only for founding members, at their founding prices "as the terms promise". — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 1; [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 6; [memory/tikka-plus-decisions.md](memory/tikka-plus-decisions.md)
4. **The payment fee changed three times in 16 days.** Business pays Paystack + 1% ("You only pay when you get paid", 18 Nov) → 1% capped at ₦8,000 a month (1 Dec) → the customer pays 5%, min ₦150, max ₦3,000, "You keep 100%" (3–4 Dec). The 25 Nov plan called 1% "the main income". — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 5.1; [memory/no-show-and-analytics-decisions.md](memory/no-show-and-analytics-decisions.md); [memory/customer-pays-fee.md](memory/customer-pays-fee.md)
5. **Free setup vs paid Studio setup.** The new direction: owners "set up the website and bookings themselves" and "free setup help for businesses switching tools". The revenue plan: sell a Studio "setup package" at about ₦50,000–150,000 ("We set up your page and run your first two drops") plus a monthly retainer. The live For businesses page sends "own web address" to Studio's contact form, while the app sells it as a Plus feature. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) sections 5, 9; [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 4; `components/landing/ForBusinesses.tsx`; [CLAUDE.md](CLAUDE.md) Tikka Plus
6. **"No new features on the marketplace" vs the marketplace as the homepage.** 17 Nov: "No new features on the marketplace, Spark or collections until the kill test is answered." 25 Nov build order: the marketplace "last: it's only as good as the pages in it". 26 Nov: the customer search became the homepage on merge day; 27 Nov collections went free; 3 Dec every page style became a full site. — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 4; [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12; git log `60fb0ff`, `fda1772`, `ef17b14`
7. **"Show up in Tikka search" (Free) vs "top of search" (Plus)** when search lists only businesses with bookings on and the files describe single-figure numbers. — `components/landing/ForBusinesses.tsx`; git log `55665e6`; [docs/HOMEPAGE_PLAN.md](docs/HOMEPAGE_PLAN.md)
8. **"Prototype, test with owners, then build" vs build the same day.** — [docs/OWNER_JOURNEYS.md](docs/OWNER_JOURNEYS.md); git log 25–26 Nov
9. **"Measure every feature from day one" vs analytics added on 1 Dec**, after most features shipped, and only inside `/app`. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12; [CLAUDE.md](CLAUDE.md) analytics
10. **Who it's for: "one person or a lean team"** vs a staff role, counter screen and team business cards built for shops with helpers (fine as a feature, but bigger salons are explicitly version 2). — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 12
11. **"Sold as available everywhere" (19 Nov) vs gated reality.** Deposits and payment links are sold on every page, but need ID approval by Tikka admin, a Verified business and a bank account, and pause after 8 Dec without an approved ID. — [CLAUDE.md](CLAUDE.md); git log `2bea709`
12. **The engineering rulebook still describes a drops company.** 9 of CLAUDE.md's 13 "rules that must never break" are about drops, claims and Tikka codes (1, 2, 3, 5, 7, 8, 11, 12, 13); 3 are general (4, 9, 10); only rule 6 (reviews) mentions bookings. — [CLAUDE.md](CLAUDE.md) "Rules that must never break"
13. **Spark** is still teased in the dashboard (settings, drop pages) as "coming soon" while the new direction puts AI "only after the daily tools", i.e. not soon. — grep of `app/`; [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 5

**Signs of spread**
- In 46 days: a drops engine with WhatsApp, a page-claim bridge with anti-cheat, a drops marketplace, a customer marketplace with search and maps, six website styles, collections and video hosting, business cards with a print kit, posters, bookings in two generations, deposits, payment links, ID checks, receipts, a ledger, a client book, web-push alerts of six kinds, an admin with five tabs, an agency site and a help centre. — sections 1–2 above
- The same day the new direction was agreed, it added content studios to the market and four more premium page styles. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 3; git log `298bc8c`, `3e53bdf`

**What works best (the evidence)**
- "Most businesses that contact us come for the free website." The website sold a second service to a customer. About ₦150,000 went through pay links for one business; 14 real payments total ₦197,000. — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 1; [memory/customer-pays-fee.md](memory/customer-pays-fee.md)
- Drops: the sealed link gets opened (81%), and one drop brought 8 new customers and about ₦208,000 recorded for about ₦35,000 in rewards; the other got 3 claims in 3 days; claim rate 9% on day one. — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) section 0; [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) section 1

### Inferences
- **Core** (backed by owner pull or real money): the free business page, bookings with free times, deposits and payment links straight to the owner's bank, and enough of Today and Customers to record who came and who paid.
- **Differentiator worth keeping but not leading with:** drops, once they can run properly (WhatsApp) and with owner-friendly words. They are the only feature with a measured "new customers" result, and new customers are what owners demonstrably pay for (per the sibling report).
- **Looks like scope creep for this stage:** six page styles and full-site collection pages; the customer marketplace as the homepage before there's supply; business cards' print kit; the drops marketplace ticker; Spark teasers; the status video; invites (already hidden); a two-generation booking system; Money's expenses and "kept" figures; five admin tabs for two active businesses.
- **Distracting or conflicting:** Tikka Studio as an agency inside a self-serve product (pricing by quote, services undecided, setup sold for ₦50k–150k while the product promises free self-setup); Plus carrying drops just as drops are de-emphasised.
- The pattern behind most contradictions is speed: decisions are made and shipped to production within a day or two (and to every business at once), then revised a few days later; docs and the terms trail behind.
- The single job Tikka does best today is the one in its own For businesses headline: **turn "How much?" into a paid booking.** Everything else should be judged by whether it helps that job or brings new customers to it.

### Gaps
- No usage data per feature, so "core vs distracting" above is judged from docs and owner quotes, not behaviour.
- No churn or retention data for the six to thirteen businesses that tried Tikka.
- No evidence on whether owners in fact insist customers use the deposit link rather than a plain transfer (the sibling report names this as the key unknown).
