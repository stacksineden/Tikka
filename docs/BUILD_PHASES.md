# Build phases: where we are

**Read this first when picking up in a new session or on another device.** It says which phase Tikka is in, what's approved, what's done and what's next. The full detail of every feature and phase is in docs/PLATFORM_VIEW.md (agreed 17 Dec 2026).

**How it works:** the phases run in order. **Each phase starts only when the founder approves it**, after seeing the one before working. When a phase is approved, done or changed, update the table and the phase's checklist here in the same session.

**The rule:** this is the last restructure. Once Phase 5 is done, Tikka goes to market as it is. New ideas or a competitor's feature go on the "Coming later" list, not into the build. Owners' bugs are still fixed.

---

## Status (update this table)

| Phase | What | Status | Approved |
|---|---|---|---|
| 0 | Settle and test (no building) | **In progress** | — |
| 1 | One plan, one story | Waiting for approval | No |
| 2 | Spark, the back office | Not started | No |
| 3 | Spark, the front desk (with the trust step) | Not started | No |
| 4 | Drops with the new card | Not started | No |
| 5 | Products on the page | Not started | No |
| 6 | Go to market | Not started | No |

Last updated: 17 Dec 2026. Nothing from this plan is built yet. (A first Phase 1 database file was started and removed the same day, when the founder asked to approve phases one at a time.)

---

## Decided (17 Dec 2026)

- **Who:** solo beauty professionals in Nigeria (Instagram and WhatsApp). Photographers keep what they have; nothing new for them until beauty is won.
- **The story:** get booked, get paid, they show up, they come back, and Spark does the work.
- **One paid plan, Spark:** ₦25,000 a month, ₦65,000 a quarter. Tikka Plus (₦10,000) goes. Only the founding quarter is sold until Phase 2 ships; then monthly opens. Current Plus owners keep their price until they renew.
- **The Christmas sale ends** in Phase 1 (only one business bought on it; the founder reconciles it). Studio's 50% ends with it. The Santa hat stays.
- **Spark without WhatsApp's API:** a front desk (the assistant on the business's page, named by the owner, linked from the WhatsApp Business greeting and away messages) and a back office (morning brief, chasing money, reminders, filling empty days, Reply for me, actions to approve). The CAC makes it automatic later; it doesn't block it.
- **Trust step** (founder's idea): Tikka writes the message with the link (the assistant works for the business, never collects money or asks for card details, PINs or codes); "Check I really work for Ada" pushes the owner to confirm from their own WhatsApp in one tap.
- **Drops:** one reward for everyone (no tiers), limited number and end date, for new customers and those who haven't been in a while (default: everyone except people who came in during the last 60 days). The card ends in Book your time; the visit stamps the loyalty card.
- **The card redesign ("The Print"):** built only in its one-reward version, with the new drop in Phase 4. Default card name "Welcome". Today's tear-open restyled.
- **Products:** a small Products section on the page (add to my booking, or buy now by transfer, collect at the shop). No delivery, no cart.
- **Frozen** (works, not promoted, no new work): marketplace and search, Bring a friend, Who sent them?, Tikka Studio, three-tier drops.

---

## Phase 0: settle and test (in progress)

- [ ] Lawyer: Spark's wording (AI provider abroad, customers told it's the business's assistant, how long chats are kept); cross-border transfer and the NDPC questions below.
- [ ] Lawyer: does a flat, free-to-claim drop need a promotion permit (NLRC, FCCPC 2026 draft)?
- [ ] Lawyer: products on the page; the move from Tikka Plus to Spark in the terms.
- [ ] Accountant: VAT on Spark.
- [ ] The WhatsApp click test: a few owners put their booking link with `?src=greeting` in their greeting and away messages for a week. Check it's clickable on Android and iPhone; count visits from that source.
- [ ] Ask 10 owners: do they pay anyone to reply to DMs or run things, and how much; what products they sell and how often.
- [ ] Pull the numbers in docs/PHASE_2.md §2.
- [ ] Set up Spark's accounts (below) so Phase 2 isn't held up.

## Phase 1: one plan, one story (waiting for approval)

- [ ] End the Christmas sale (database change and test).
- [ ] Plans can be on or off sale; quarter only until Phase 2.
- [ ] Tikka Plus becomes Spark in every screen, help guide, the partner page and the invite card.
- [ ] The founding pre-sale page (₦65,000 a quarter, locked).
- [ ] New hero, page title, pricing (Free and Spark), FAQ.
- [ ] Freeze the frozen features out of the menus and pitches.
- [ ] Checked at 375px; tests, lint and typecheck pass; pushed once when the founder says.

## Phases 2 to 6

The checklists are in docs/PLATFORM_VIEW.md, "The build plan". Copy a phase's list here when it's approved.

---

## What Spark needs set up (registrations and outside tools)

### Needed

| What | Why | Notes |
|---|---|---|
| **An AI provider account** (Anthropic for Claude, or OpenAI) | Spark's thinking | In Tikka's name. Low-cost model for chats (Claude Haiku 5.5 or similar, about ₦1,200–₦4,800 per business a month), a mid model for drafts (docs/SPARK.md §6). Pick by testing 50–100 real customer messages. One provider to start. |
| **A dollar card for its billing** | AI providers bill in dollars, usually prepaid credits | Naira cards often hit FX limits; a domiciliary or virtual dollar card works. Set a monthly spend limit in the provider's console. |
| **The provider's data processing terms** (DPA) and confirmation it doesn't train on Tikka's data | Nigeria's data law | Needed for the lawyer's cross-border transfer paperwork. |
| **The API key in Vercel's environment variables** | So the server can call it | Server only; never in the browser. |
| **Vercel Pro** | AI replies take longer than the Hobby plan comfortably allows, and the Hobby plan's storage is already full | Already planned for January 2027; do it before Phase 2 goes to owners. |

Already have: Supabase (chats, saved answers and costs are stored there), web push (the owner's notifications), Paystack (Spark's payments).

### Not needed

- WhatsApp's API, Meta verification or a Tech Provider account (that's later, after the CAC).
- A separate vector database (Postgres in Supabase is enough).
- SMS.
- A chatbot platform (respond.io, Wati and similar): Spark is built into Tikka.

### Optional

- An AI monitoring tool (Langfuse and similar) to review Spark's answers. Start by logging every answer and its cost in Tikka's own database instead.

### Legal and regulatory (with the lawyer)

- **NDPC:** sending customers' messages to an AI provider abroad is a cross-border transfer under the Nigeria Data Protection Act. It needs a lawful basis (an NDPC-approved transfer instrument or standard clauses) and a data protection impact assessment. Ask whether Tikka must register with the NDPC as a data controller of major importance (registration is renewed every year).
- **Privacy policy and terms:** Spark's wording.
- **CAC:** not needed for Spark to work, but the NDPC registration and company billing go more smoothly once Tikka Limited is registered.

---

## Where things live

- docs/PLATFORM_VIEW.md: every feature, the plans, the price research, what's quietly there, frozen and later, and the full build plan.
- docs/REWARD_CARD.md: the card redesign (now one reward only).
- docs/SPARK.md: Spark's research, costs and models (15 Dec 2026; its pricing options are replaced by the one plan).
- docs/PHASE_2.md: the 16 Dec plan; where it disagrees, PLATFORM_VIEW.md wins.
