# Spark: Tikka's assistant for businesses

Written 15 Dec 2026 from a planning conversation with the founder. **Nothing here is built or final.** Spark today is still the "coming soon" teasers in PRD B12, and those are switched off (`SPARK_TEASERS` in `lib/features.ts`). The priority now is CAC registration (docs/CAC.md); everything below waits for it or for a decision.

## Recommendation (15 Dec 2026, end of the day): Spark fills your empty slots

**Position:** not "an AI chatbot" but **"Spark fills your empty slots and brings customers back."** That's direct money, it's what the big booking platforms sell their AI for, and Meta's agent can't do it, because it only answers when someone writes and doesn't know the calendar or the client book.

What the market sells (vendor pages, checked 15 Dec 2026):
- **Vagaro:** Vera plus "Fill My Books": finds gaps and cancellations, matches open slots to clients, outreach within minutes, the owner sets the incentive (or none).
- **Fresha:** AI scheduling, plus off-peak and last-minute pricing.
- **Zenoti:** fills gaps from the waitlist, flags lapsing clients, sends win-back offers.
- **Booksy:** flash sales and win-back; Boost charges only for new clients it brings (about 30% of the first visit).
- **Vyné:** Vee drafts a post for a free afternoon.

The pattern: **AI is paid for when it fills the book, not for chatting.**

**Spark's three jobs, in order of value:**
1. **Fill my empty slots** (the core).
   - Every morning, and when a booking is cancelled, Spark looks at the next 3 days' gaps (`freeDays()`).
   - It picks who to ask: the waitlist, customers due back, "not back", loyalty cards one stamp from a reward, open Tikkas.
   - It writes each message in the owner's voice; the owner sends it from their own WhatsApp with one tap, like Follow up.
   - It makes a status image for the free time (the existing status image).
   - An optional last-minute offer, in the owner's words, never a percentage by default.
   - Bookings from these messages carry a tag, so Spark can say **"Spark filled 6 slots this week: ₦92,000"**. That line goes on the "What Tikka Plus brought you" card.
   - Most of it is rules Tikka already has. AI only writes the words, so it's cheap.
2. **Front desk:** the chat on the business page, plus the link in the WhatsApp greeting and away message (§0). Enquiries get answered and booked, without Meta.
3. **The owner's helper:** "Reply for me" (paste a DM), drop advice, the weekly read.

**Dependence:** only an AI provider, and Claude or GPT can be swapped. WhatsApp is used only through the owner's own taps and their app's standard greeting message, so no WhatsApp update can switch Spark off.

**Price, the middle ground:**
- **Put Spark into Tikka Plus at ₦10,000 now**, not a separate tier. It's a reason to stay, and the card shows what it filled.
- No survey measures what Nigerian small businesses will pay for software. Subscriptions are a hard sell, so the case has to be proven in naira every month.
- **After about 2 months of real numbers:** if Spark routinely fills more than the price, move Tikka Plus to ₦15,000 for new subscribers and keep current ones at their price.
- Pay-per-result (like Booksy Boost) is a later option, if subscriptions stall.

**Before building:**
1. Ask 10 owners: "If Tikka filled your empty Thursday and showed you the naira, would you keep paying?"
2. Check how much owners already use Follow up.

Build order (each 2–3 weeks): Fill my empty slots → front desk → helper. None of it needs CAC or Meta.

## 0. Rethink, later on 15 Dec 2026: probably no WhatsApp auto-replies

Three findings point away from Spark answering on businesses' WhatsApp:

- **Meta already does it.** Meta Business Agent (formerly Business AI) launched globally inside the WhatsApp Business app on 3 Jun 2026 (TechCrunch). It answers customer questions, books appointments and hands over to a person. It's rolling out by country, and some reports say it comes with WhatsApp Business Premium. An owner can check for "AI agent" in the app's Tools tab. Tikka can't out-compete Meta inside Meta's own app, and any WhatsApp feature Tikka builds depends on Meta's terms and prices.
- **Vyné** (vyne.live), a Nigerian booking app for the same trades (beauty, photographers, videographers; Lagos, Abuja, Delta, Port Harcourt), sells its assistant **Vee to the pro, not to customers**. Vee helps fill open times (drafts a post for a free afternoon), answers business questions, drafts replies and captions, and suggests offers. Customers book through the link, and WhatsApp stays a "Message on WhatsApp" button. Vyné offers a free plan with 0% commission and a client-paid booking fee; its Pro plan has no price yet. It isn't live: "still being built", 39 of 100 founding spots left (checked 15 Dec 2026). **It's a direct competitor to watch.**
- **Fresha** sends WhatsApp reminders from **Fresha's own verified number**, not each business's (businesses pay from a messaging balance). Two-way WhatsApp chat is only on its roadmap. Big platforms avoid connecting every business's number.

**Direction (proposed, founder to decide):** Spark is **the owner's assistant inside Tikka**, depending only on an AI provider. It uses Tikka's own data, which Meta's agent doesn't have:
- **"Reply for me":** paste a DM, get the answer with real prices and free times.
- Follow-up messages written per person.
- "**Fill my empty slots**": spots quiet times and drafts a status post or offer.
- Drop advice and a weekly read.
- Optionally, a chat on the business page.

**The founder's bridge to WhatsApp, with no API (15 Dec 2026):** the owner sets the WhatsApp Business app's own **greeting message** (and away message) to send their Spark chat link, e.g. "Hi! I'm with a customer right now. For prices, free times and booking, chat with me here and you'll get an answer straight away: usetikka.com/toyin/chat". The link opens Spark on their Tikka page.
- **What Spark can do there:** prices, free times, booking, the deposit, the pass, and "₦X from Ada? Check your bank app" to the owner.
- **Why it's safe:** the greeting and away messages are standard, free features of the app, so a Meta change can't switch off Tikka. Nothing about Tikka depends on it.
- **Limits:** the greeting goes on a customer's first message or after 14 days without one; away messages only in the hours the owner sets. Customers who'd rather wait on WhatsApp just wait, as today.
- **What Tikka adds:** Spark settings give the owner the exact message to copy, with steps to paste it in WhatsApp Business (Settings → Business tools → Greeting message / Away message).

**Weight (founder, 15 Dec 2026):** DMs are a mild pain owners already work around. The value that sells Tikka Plus is what brings customers in: drops, first offers, the loyalty card, Bring a friend, campaigns. So Spark is an extra on top of those, not the main reason to pay.

Where Meta's Business Agent is available, Tikka's job is to be where its bookings land: the owner gives the agent their Tikka booking link. Sections 4–5 (connecting WhatsApp) stay as research, not the plan.

> Sections 1 and 3 to 8 below are the earlier plan (Spark answering on businesses' WhatsApp through Meta), kept as research. The current direction is the Recommendation and section 0 above, and the week in section 2.

## 1. What Spark is

An assistant that answers a business's customers on the business's own WhatsApp number, books them in, and tells the owner what needs them. It also writes follow-ups and suggests drops and offers.

**The value is one thing above all: enquiries answered in seconds instead of hours, turned into bookings.** A DM at 11pm answered the next afternoon is usually a lost customer. One saved booking (₦15,000–₦50,000) pays for a month.

The other parts:
- Writing follow-ups. Tikka already writes these (Follow up, reminders, review asks); Spark only makes them personal and saves the tap.
- Payment nudges. Spark can say "₦X from Ada? Check your bank app", but **never confirms a payment**. It can't see the bank, and the owner checks their balance (docs/DIRECT_TRANSFERS.md).
- Drop advice and a weekly read. Nice to have, but not worth paying for on its own.

The pitch: **"Spark answers your customers while you're working, and books them in."** Not "AI assistant".

## 2. A week with Spark (the worked example; replaces the earlier auto-reply day, 15 Dec 2026)

Toyin's Touch, a hair studio in Lekki. Tikka Plus with Spark, about 80 customers in Tikka, loyalty card of 6 (free wash at 3, free style at 6). Names and numbers are examples.

- **Monday 8:00am.** Spark checks the next 3 days on Calendar: Tuesday is full; **Wednesday 2–6pm is empty**; **Thursday 10am–12pm is empty** because Funmi cancelled last night. One push: "2 gaps this week: Wednesday afternoon and Thursday morning. I've picked 7 people to ask."
- **8:05am, Fill my slots on Today.** Spark picked people from what Tikka knows, each with a message in Toyin's voice:

  | Who | Why Spark picked them | Message |
  |---|---|---|
  | Bisi | Due back (knotless 6 weeks ago) | "Your braids must be due. I have Wednesday at 2pm free, shall I book you in?" |
  | Kemi | On the waitlist | "A place just opened Thursday at 10am. Do you want it?" |
  | Ada | One stamp from her free style | "One more visit and your next style is free. Wednesday 3pm?" |
  | Chioma | Unused Tikka from the drop | "Your free edge tidy is still waiting. Want to come Wednesday afternoon?" |
  | Ngozi | Not back in 2 months | "It's been a while. I've got Thursday morning free, I'd love to see you." |
  | 2 others | Due back soon | … |

  Every message ends "Or pick a time here: usetikka.com/toyin?s=…", where the tag marks bookings as Spark's. Toyin taps Send on each: WhatsApp opens ready, she sends from her own number, and comes back. Seven taps, about two minutes. Spark also offers a **status picture** ("Free this Wednesday 2–6pm · Book here", her colours and best photo) for her WhatsApp status.
- **Monday, as replies come in:**
  - Bisi books Wednesday 2pm from the link and pays her deposit: filled, recorded as Spark's.
  - Kemi replies "Yes please!" on WhatsApp. Toyin adds the booking on Calendar, and Tikka asks "Did this come from Spark's message?" Yes: filled.
  - Ada books Wednesday 3pm from the link; Take payment on Wednesday offers her loyalty reward: filled.
  - A new customer sees the status picture, opens Toyin's page, asks Spark in the page chat about boho knotless, gets the real price, and books Thursday 11am: filled.
  - Chioma and Ngozi don't answer. Spark tries them again at the next gap, never daily.
- **Monday 11pm, an enquiry on WhatsApp.** Toyin's **greeting message** (set once, a standard WhatsApp Business feature) replies: "For prices, free times and booking, chat with me here and you'll get an answer straight away: usetikka.com/toyin/chat". Spark answers on her page (price, Friday 1pm, ₦10,000 deposit), and the customer pays and gets their pass. No Meta approval, no WhatsApp connection.
- **Wednesday.** Both gaps are full.
- **Sunday evening, the weekly read:** "This week Spark filled 4 slots: ₦96,000. 3 from your messages, 1 from your status picture. Chioma and Ngozi haven't answered; I'll ask them at your next gap. Tuesday afternoon is empty next week: want to start a small drop for it? I've filled in the builder."
- **End of the month, the Tikka Plus card:** "What Tikka Plus brought you since 3 Dec: ₦312,000"
  - Spark filled 14 slots: ₦168,000
  - Drop Tikkas: 6 customers, ₦98,000
  - Loyalty rewards: 3 customers, ₦31,000
  - Bring a friend: 1 customer, ₦15,000

  "That's 31 times what a month of Tikka Plus costs." That card is what makes her renew.

```
Calendar (gaps)  ─┐
Client book      ─┤                ┌─► Owner taps Send ─► her WhatsApp ─► customer
Loyalty / Tikkas ─┼─► Spark picks ─┤                                           │
Waitlist         ─┘   & writes     └─► Status picture ─► her status ──────────►│
                                                                               ▼
WhatsApp greeting ─► Spark chat on her page ─────────────────► booking (tagged "Spark")
                                                                               │
                                                   "Spark filled N slots: ₦X" ◄┘
                                                   on Today and the Tikka Plus card
```

**Spark never:**
- messages anyone without the owner's tap
- promises a discount the owner didn't set
- confirms a payment
- shows staff a number (rule 4)

It depends only on Tikka's data, an AI provider for the words, and the owner's own WhatsApp used the normal way.

## 3. The owner can always step in

- **When the owner types, Spark steps back.** With coexistence, Meta sends Tikka a copy of messages the owner sends from their phone ("message echoes"; confirm in the sandbox). That chat becomes "owner is handling it" until the owner hands it back or the chat goes quiet (12 hours, the owner can pick).
- **Last-second check:** just before sending, Spark drops its reply if the owner typed since it decided.
- **Modes for all chats:** *Answer for me* · *Only when I'm busy* (wait ~10 minutes in opening hours, answer at once at night; probably the default) · *Write it, I'll send* (drafts only; good for the first week).
- **For one chat:** Spark answers / I'll handle this one / Never for this person.
- **Always ask me about:** discounts, weddings and events, complaints, refunds, prices above an amount, or anything the owner types in. Spark sends a push with a draft (**I'll reply** / **Use Spark's draft**) instead of answering.
- **Honesty:** if asked, Spark says it's the business's assistant and offers to get the owner.

## 4. Connecting WhatsApp: what works from Nigeria

**Coexistence** (Meta, 2025–2026) lets a number stay in the WhatsApp Business app on the owner's phone while software reads and replies on it. Chats show in both. Providers say Nigeria was added around April–May 2026; one older list still excludes it, and Meta's own pages name no countries. **Test it with one real Nigerian number first.**

Known limits (from providers' docs):
- WhatsApp Business app 2.24.17 or later.
- Up to 6 months of one-to-one history, copied once, within 24 hours of connecting.
- Group chats aren't synced.
- Removing the app disconnects the number.

**Owners log in with Facebook** in Meta's signup popup. Many don't have or remember an account, so test how much this slows sign-up.

**There is no way into WhatsApp except through Meta.** Every provider (360dialog, Twilio, Infobip, the Nigerian ones) sits on Meta's platform and Meta's rules. Unofficial tools that drive WhatsApp Web (Baileys, whatsapp-web.js and services built on them) break WhatsApp's terms and get numbers banned; a business losing its customer number would be a disaster, so Tikka never uses them. The alternatives are other channels: Spark on the business page (§5), "Reply for me", SMS.

**Two different Meta checks, often confused:** *business verification* (Meta confirms the legal company: CAC documents) and the *display name* review (the name customers see on each WhatsApp number; it must clearly match the business's brand and website). A number can be used while either is pending, with lower sending limits and, for a pending name, without the name showing. A display name stuck in rejection for months, while the number works, is usually the name review, not verification.

### If coexistence turns out not to be available

Nothing already built breaks, and CAC, Paystack and Tikka's own number are unaffected. Only Spark on the business's own number changes: without coexistence, connecting a number moves it off the WhatsApp Business app on the owner's phone. They'd lose the app on that number: the phone chats, status, catalog, groups and the old history. Few owners will accept that. The ways round it:

1. **A second number for Spark** (recommended fallback): the owner keeps their usual number in the app, and a new number is connected to Spark (a cheap new SIM). "Book on WhatsApp" on their Tikka page, Instagram bio, posters and business cards points to the Spark number. Spark handles booking and price questions there; the personal number stays theirs. Cost: customers have two numbers, and DMs to the old number still need "Reply for me".
2. **Tikka's own number, for every business:** customers message one Tikka number from a business's link (`wa.me/<tikka>?text=TOYIN`), and Spark answers as that business's assistant. It needs nothing from the owner, but customers talk to "Tikka", not the business, which goes against business-first. Only for booking from links.
3. **No WhatsApp connection at all:** "Reply for me" plus Spark on the business page. Works everywhere, today.
4. **A full Tikka inbox** that replaces the WhatsApp app for that number (the owner chats inside Tikka, with push notifications). It's a big build and asks owners to change habits; not recommended.

### Direct to Meta, not 360dialog

- Any company connecting other businesses' numbers must register as a **Meta Tech Provider**, even through 360dialog. 360dialog guides you through the steps but doesn't skip them. Tikka needs **classic** Meta business verification either way; 360dialog's "partner-led" shortcut doesn't count.
- 360dialog's partner-paid billing is €500 a month (Growth plan) plus about €25 per connected number per month. That's more than a business pays Tikka, so it **loses money** at our prices. Numbers are billed for the whole month they're connected.
- **Going direct:** no monthly fee and no fee per number, and Tikka already calls the Cloud API for its own number. The catch: Tech Providers have no credit line, so **Meta bills each business for paid messages with the business's own card**.
- **How to avoid owners needing a card:** Spark only replies to customers who wrote first (customer service messages, which have been free). Follow-ups Spark writes still go from the owner's own phone with one tap, which is free. **Confirm:** Nigerian press reported changes to charges on business replies from 1 Oct 2026, with conflicting figures (about ₦9–₦84 a message by type). Check Meta's rate card, and whether Meta asks for a card even for free replies.
- If Meta forces cards anyway, look at a provider that charges **per message, with no fee per number** (Twilio works that way; its coexistence support is unchecked).

## 5. How it works technically

Today `app/api/whatsapp/webhook/route.ts` and `lib/whatsapp/send.ts` handle one number (Tikka's), with the key in env vars (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`). Spark needs the same for many numbers.

```
Customer → Meta (Cloud API, coexistence) → Tikka webhook → which number?
   Tikka's own  → today's claim / Notify me code (unchanged)
   a business's → save message → Spark rules → AI + Tikka actions → reply queue → Meta → customer
                                    └→ hand to owner (push)        └→ last-second check for owner echoes
```

1. **Connect (once per business):** a Connect my WhatsApp page loads Meta's Embedded Signup (v4; v2 was deprecated 15 Oct 2026). Tikka's server exchanges the returned code for the business's key and subscribes the app to that account's webhooks. New table `whatsapp_connections` (business, account ID, number ID, key in Vault, status, mode, connected date). Never sent to the browser.
2. **Inbound:** same webhook URL; route by `value.metadata.phone_number_id`. Save every message in `spark_messages` (business, customer number, author: customer / spark / owner, text, time). Answer Meta within a second; do the work in `after()` or the queue.
3. **Owner echoes:** save the owner's messages as "owner" and mark the chat "owner is handling it".
4. **Spark rules** (plain code, unit-tested like `lib/redeem.ts`): on/mode, Never list, owner recently typed, busy-mode wait (a row with "answer after"; the cron or a delayed job checks again), opening hours, Meta's 24-hour window.
5. **AI, with fixed actions only.** It gets the business's facts (services, exact prices, options, rules, hours, address, deposit, FAQs), the customer's client-book facts, and the last ~20 messages. Its actions call existing code:
   - free times → `freeDays()`
   - price → `lib/booking-price.ts`
   - hold a time → the `book_time_v2()` path, source "spark"
   - payment details → `pay_route()` / transfer details
   - payment link
   - pass to owner (reason + draft)

   There is **no action** to confirm a payment, give a discount or change a price.
6. **Checker on every reply** before sending: prices must match what the actions returned, no gambling words (rule 8), sensible length; if unsure, it goes to the owner.
7. **Send** through the existing queue with the business's number and key. Customers waiting for a reply go before bulk messages (rule 7).
8. **Owner side:**
   - Spark card and inbox on Today (owners only, never staff: rule 4)
   - pushes via `lib/push.ts`
   - a Spark settings page (add it to `components/dashboard/Nav.tsx` for both phone and desktop)
   - Spark lines in the 1pm, 6pm and 8pm messages
   - the weekly read prefills the drop builder
   - `app_switches.spark` plus a per-business off switch in /admin
9. **Running it:**
   - a monthly limit per business, with the AI cost recorded per business (admin sees it)
   - a test set of ~100 real-style chats (English, Pidgin, mixed Yoruba and English, rude, tricky), run before every change
   - chats kept 90 days
   - `admin_forget_person()` deletes Spark messages too
   - error tracking as now

### Build order

| Stage | What | Time | Needs Meta? |
|---|---|---|---|
| 1. "Reply for me" | The owner pastes a customer's message; Spark drafts the answer from Tikka's data, and the owner sends it from their WhatsApp. Spark writes Follow up messages. Drop advice. Weekly read. | 2–3 weeks | No |
| 2. Spark on WhatsApp | Connect, webhook routing, rules, AI actions, inbox, pushes, templates | 4–6 weeks | Yes: verification, Tech Provider, app review |

**Option raised 15 Dec 2026: Spark on the business page, no Meta at all.** The founder is wary of depending on third parties' terms and plans. Instead of (or before) WhatsApp, Spark answers in a chat on the business's own Tikka page (`/[slug]`, and `/book/[slug]`): prices, free times, booking, the deposit, the pass. It asks for a WhatsApp number only when it needs to hand over to the owner, and then the owner continues on WhatsApp as today.
- **For it:** no CAC, Meta, coexistence or message fees; Tikka owns the rules; quick to build on Stage 1's AI and actions; it turns page visits into bookings.
- **Against it:** Nigerian customers mostly DM on WhatsApp and Instagram, not on websites, so it doesn't take the WhatsApp load off the owner. It only reaches people already on the page, who can already see prices and book.
- **Rules if built:**
  - load the chat only when tapped, so the page stays light
  - rate-limit it per visitor and IP (`rate_hit()`), with a monthly limit per business
  - fixed actions only (no number or customer data ever returned to a visitor, rule 4)
  - show the drop band and "Made with Tikka" rules unchanged
- **Measure it:** chats started per page visit (`page_visit_stats()`), bookings from chat, and handovers.

Proposed order if the WhatsApp path stays uncertain: Stage 1 ("Reply for me" for the owner's WhatsApp DMs) and Spark on the page together, then WhatsApp only once both show value.

Stage 1 builds the AI part, its actions, the checker and the test set that Stage 2 reuses. It also tests whether owners use it daily. Note: docs/REVENUE_PLAN.md says no new Spark work until the pilot's main test is answered; the founder decides when Stage 1 starts.

## 6. Money

### Running costs per Spark business (estimates; ₦1,600 to $1; check against the pilot)

Assumptions: a light business has ~10 chats a day (~1,350 AI calls a month), a busy one ~30 chats a day (~5,400 calls); about 1.5 calls per customer message; the business's facts are cached.

| Model (price per 1M tokens, Dec 2026) | Light | Busy |
|---|---|---|
| Claude Opus 5.5 ($4 / $20) | ~₦45,000 | ~₦180,000 |
| Claude Sonnet 5.5 / GPT-6.2 Sol ($2 / $10) | ~₦23,000 | ~₦90,000 |
| GPT-6.1 Terra ($1 / $5) | ~₦11,000 | ~₦45,000 |
| GPT-5.6 Luna ($0.20 / $1.20) | ~₦2,500 | ~₦10,000 |
| **Claude Haiku 5.5 / GPT-6 Luna ($0.10 / $0.50)** | **~₦1,200** | **~₦4,800** |

Other costs:
- Meta's message fees go to the business if Tikka is direct (and replies to customers who wrote first have been free).
- Supabase Pro + Vercel Pro is about ₦72,000 a month, shared by everyone.
- Paystack takes 1.5% + ₦100 on the payment.
- Partners get 30% of the business's payments for its first 12 months, if referred.

### Models (proposed, not decided)

| Job | Volume | Model level |
|---|---|---|
| Answering customers | Thousands a month | Low-cost: Claude Haiku 5.5 or GPT-6 Luna (₦1,200–₦4,800 per business) |
| "Needs you" drafts and unsure chats | Tens a month | Mid: Claude Sonnet 5.5 |
| Weekly read and drop strategy | 4–10 a month | Top: Claude Opus 5.5 (under ₦500) |

Opus for every chat would cost more than a busy business pays. **Claude or GPT is decided by a test on 50–100 real DMs** (right price? real free times? handed over when it should? never confirmed money? sounds like the owner?), not by price; at the low-cost level they cost the same. One provider is simpler; the code keeps the model behind one function, so switching is cheap.

### Price (proposed, not decided)

**Option 1:** raise Tikka Plus to ₦15,000 with Spark. It works for light businesses (₦13,375 kept, 89%), but busy ones keep only ₦9,475 (63%) and ₦4,975 (33%) if a partner referred them. Everyone pays more, including those who don't need Spark, and current subscribers see a price rise.

**Option 2 (recommended):** keep Tikka Plus at ₦10,000 a month / ₦25,000 for 3 months, and add a tier above it, e.g. **Tikka Pro: everything in Tikka Plus, plus Spark**:
- ₦25,000 a month (about ₦60,000 for 3 months)
- Spark answers up to **3,000 customer messages a month** (about 25 chats a day), then switches to *Write it, I'll send* until next month

| Per business | Light | Busy (at the limit) |
|---|---|---|
| Kept after Paystack and AI | ₦23,225 (93%) | ₦20,225 (81%) |
| If a partner referred them (30%) | ₦15,725 (63%) | ₦12,725 (51%) |

Competitor check: Chat Buddy Bot charges ₦25,000 a month for 200 conversations and nothing else.

Ask the accountant whether Tikka Limited must charge VAT; it would come out of these prices.

### Competitors (from their own marketing, unverified)

| Product | What it says it does |
|---|---|
| Chat Buddy Bot | ₦25,000 a month for 200 conversations; English and Pidgin |
| Blyssbook | WhatsApp AI on its Professional and Enterprise plans |
| Botglam | AI answers prices and availability, collects deposits |
| Buk.ng | Includes an AI assistant on its free plan |
| DMly | AI replies on WhatsApp with booking and payment features |
| Glown | WhatsApp booking links and deposits |

Tikka's edge: Spark sits on the calendar, prices, deposits, client book, loyalty card and Follow up the owner already uses. Most of these are bots added to a booking page. White-labelling one is possible but gives that edge away.

## 7. Decisions still open

1. Tier or raise? (Recommended: Tikka Pro at ₦25,000; Tikka Plus unchanged.) The tier's name.
2. The monthly limit (3,000 customer messages?) and what happens after it.
3. Partner share on the new tier: 30%, or 20%?
4. Spark replies only to customers who wrote first, so owners don't need a card on Meta. (Proposed.)
5. Models: the three-level mix; Claude or GPT by the DM test.
6. When Stage 1 starts, given the REVENUE_PLAN focus rule.

## 8. What's needed before Stage 2

1. **CAC (Tikka Limited), bank account, Paystack Registered**: see docs/CAC.md.
2. **Meta Business portfolio** in the registered name: usetikka.com domain verified, an @usetikka.com email, classic business verification on the day the certificate arrives.
3. **Tech Provider registration** and Meta app review (Tikka's existing Meta app may be reused).
4. **Sandbox test:** connect one real Nigerian number with coexistence; confirm message echoes and history sync; watch 3 owners go through the Facebook login. **Try this early, even before CAC:** with Tikka's existing Meta app, a test user with a role on the app can go through Embedded Signup without Advanced access. Use a spare WhatsApp Business number on a Nigerian SIM, not a real business's. If Meta refuses an unverified app, that's learned at no cost. It settles "is coexistence supported in Nigeria" before any time goes into Stage 2.

Evidence that the route works from Nigeria (checked 15 Dec 2026): Nigeria and South Africa were added to coexistence in April 2026 (a docs pull request checked against Meta's docs gives 15 Apr 2026; Coral's docs had them excluded as of 1 Feb 2026). Nigerian companies sell the official API as Tech Providers or on top of one (e.g. StartMessaging, self-reported; Blyssbook says it's built on the official API). Nobody publishes pass/fail rates for Meta verification. Nigerian products say they connect Nigerian numbers with coexistence: SabiBot (its own site: "including WhatsApp Business App Coexistence") and DMly (a newsletter: keep the Business app on your phone). Several vendors' pages (Wali, ChateCommerce, sandr.ai) still list Nigeria as unsupported, probably written before April 2026. **The quickest proof needs no code:** start a free trial of SabiBot or DMly and connect a spare Nigerian WhatsApp Business number. If it connects with coexistence, Meta supports it for Nigeria today.
5. **5 pilot owners** (beauty and photography) and **50–100 real customer DMs** (their OK, numbers removed) for the test set.
6. **AI provider account** with a dollar card.
7. **Lawyer:** Spark wording for the privacy policy and terms (chats processed by an AI provider abroad, NDPA; customers told it's the business's assistant; how long chats are kept).

## Sources (checked 15 Dec 2026)

**Coexistence**
- Meta: [onboard Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)
- [ChakraHQ](https://chakrahq.com/article/whatsapp-coexistence-live-eu-uk-europe-whatsapp-business-for-api-live)
- [Sanuker](https://sanuker.com/whatsapp-coexistence-business-api/)
- [360dialog](https://docs.360dialog.com/docs/resources/phone-numbers/coexistence)
- [Wati](https://www.wati.io/en/blog/whatsapp-coexistence-solution/)

**Tech Providers and billing**
- Meta: [Tech Providers](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers)
- Meta: [partners overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/overview/)
- Meta: [Embedded Signup](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview/)
- 360dialog: [Tech Provider program](https://docs.360dialog.com/partner/get-started/tech-provider-program)
- 360dialog: [Meta business verification](https://docs.360dialog.com/partner/onboarding/meta-business-verification)
- 360dialog: [partner-paid billing](https://docs.360dialog.com/partner/get-started/billing-and-invoicing-guide/partner-paid)
- [Twilio Tech Provider FAQ](https://twilio.com/docs/whatsapp/tech-provider-program/faq)

**Message pricing**
- [Meta pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- [ThisDay](https://www.thisdaylive.com/2026/08/30/meta-to-charge-businesses-for-whatsapp-messages-from-october-1/)
- [Dubawa](https://dubawa.org/misleading-whatsapp-not-set-to-charge-nigerians-n14-per-message/)
- [ChatMaxima Nigeria rates](https://chatmaxima.com/whatsapp-api-pricing/nigeria/)

**AI prices**
- [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
- [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)

**Competitors**
- [Chat Buddy Bot](https://chat-buddy-8e3t.vercel.app/)
- [Blyssbook](https://blyssbook.com/ng)
- [Botglam](https://liners.com/botglam)
- [Buk.ng](https://api.buk.ng/)
- [DMly](https://dmly.io/ng/)
- [Glown](https://www.glown.io/salon-booking-software-nigeria)
