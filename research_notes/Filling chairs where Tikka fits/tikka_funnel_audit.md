# Tikka funnel audit: drops and the loyalty card across attention, lead capture, visit, repeat and referral (repo as of 13 Dec 2026)

Scope: only drops and the loyalty card. Booking pages, websites and deposits are excluded except where a drop or loyalty feature depends on them. All sources are files in the Tikka repo (`/Users/sarmueil/Desktop/tikka`), cited as relative links. No database was queried. The Maril Kay figures marked "(requester)" were supplied in the research brief from her drop dashboard; they are compared with the repo's own record where one exists.

Context that changes almost every answer: **production runs in page-claim mode** (`TIKKA_CLAIM_MODE=page`) because Meta's business verification for Tikka's WhatsApp number isn't done. Claimers type a number; Tikka never messages those numbers, and Notify me is closed — [docs/LAUNCH.md](docs/LAUNCH.md) line 45 and unchecked line 55 "Meta Business verification"; [app/api/notify/route.ts](app/api/notify/route.ts) lines 23–24; [lib/claim-mode.ts](lib/claim-mode.ts).

## 1. What happens to a claimer after they claim

### Takeaway
On paper the claimer journey is fully automated over WhatsApp (card, resend, visit-day reminder, expiry reminder, thank-you with bounce-back and review link, drop-live alerts). In production page mode none of those messages go out. What a claimer actually gets is the card on screen, a "Save my Tikka" button, a visit-plan or "Book a time" prompt, and later a next-visit (bounce-back) card that they can only find by reopening the used card's page. Everything else is the owner messaging people by hand from their own WhatsApp, prompted by in-app lists and one web push.

### Cited Findings
**Designed (WhatsApp mode) touches, none of which reach page-mode claimers**
- WhatsApp-only touches in the spec: card delivered, card resent, expiry reminder (`tikka_expiry_reminder`), visit-day reminder (`tikka_visit_reminder`), thank-you + bounce-back + review link, Notify me confirmation, drop-live alert — [docs/PRD.md](docs/PRD.md) A3, as audited in [research_notes/Tikka drops dissected/tikka_drops_audit.md](research_notes/Tikka%20drops%20dissected/tikka_drops_audit.md) line 50.
- `enqueue_message()` never queues a WhatsApp message for an unconfirmed (typed-number) claim; drop-live alerts skip unconfirmed leads; Notify me is closed in page mode — [CLAUDE.md](CLAUDE.md) page-claim paragraph; [app/api/notify/route.ts](app/api/notify/route.ts) lines 23–24.

**What a page-mode claimer actually sees, in order** ([components/claim/ClaimFlow.tsx](components/claim/ClaimFlow.tsx))
- Claim sheet: first name, typed Nigerian number, and a "Send me future drops from {business}" checkbox (line 882–883), unticked by default (`useState(false)`, line 98). Since the December plan it shows on every page claim, but "it still only counts once the number is proven" at the counter — [CLAUDE.md](CLAUDE.md) "The December 2026 plan"; [docs/PLAN_DEC_2026.md](docs/PLAN_DEC_2026.md) item 15.
- Reveal, then "Save my Tikka" (line 1132): the claimer has to message or screenshot the card to themselves; there is no delivery.
- After the reveal: if bookings are on, "Book a time to use it" (opens the business page with `?tikka=`); otherwise "When will you come in?" (visit plan, `visitOptions`, line ~952–988). The visit-day reminder for that plan only runs for confirmed numbers — [research_notes/Tikka drops dissected/tikka_drops_audit.md](research_notes/Tikka%20drops%20dissected/tikka_drops_audit.md) line 43.
- "Share my Tikka" (line 749) shares the card image; no reward or tracking of who it reaches beyond a `share` tap count added in December — [CLAUDE.md](CLAUDE.md) "Results … 'Share my Tikka' taps".
- While the card is open it polls `/api/card-status` so review stars appear at the counter after redemption — [CLAUDE.md](CLAUDE.md) "Reviews for page claims".

**Expiry**
- Every Tikka lasts a set number of days after claiming (7, 14 or 30), even past the drop's end; the builder nudges Beauty and Photography from 7 towards 14 (`PLAN_AHEAD`, `shortValidityHint()`) — [CLAUDE.md](CLAUDE.md) rule 13; [lib/drop.ts](lib/drop.ts) line ~342.
- The only extension is the owner's "Give more time" (7 days, once, owner only, never shown to customers) — [CLAUDE.md](CLAUDE.md) "Give more time"; [lib/more-time.ts](lib/more-time.ts).
- With no message channel, forgotten Tikkas "expire silently" — [research_notes/Tikka drops dissected/tikka_drops_audit.md](research_notes/Tikka%20drops%20dissected/tikka_drops_audit.md) line 175.

**The bounce-back (next-visit Tikka)**
- On by default: `DEFAULT_BOUNCE_BACK = { type: "percent_off", value: 10, what: "your next visit", validityDays: 30 }` — [lib/drop.ts](lib/drop.ts) line 313. Every beauty template carries one (10% off or ₦2,000 off over ₦8,000) — [docs/drop-templates.md](docs/drop-templates.md) lines 47–55.
- Created on redemption (`kind='bounce_back'`). Since 1 Dec the used card's page links to it because page-mode claimers otherwise had no way to find it — [supabase/migrations/20261201100000_next_visit_on_card.sql](supabase/migrations/20261201100000_next_visit_on_card.sql); ClaimFlow lines 632 ("Thanks for visiting {business}. Here's something for your next visit."), 654, 733–737 ("Book your next visit").
- Nothing on the counter screen mentions it: a search of `components/redeem/` for "bounce" / "next visit" returns nothing ([components/redeem/](components/redeem/)).
- It is not in the owner's follow-up lists: `followupKind()` returns null for any redeemed lead (`if (l.redeemed) return null;`) — [lib/followups.ts](lib/followups.ts) line ~45; `getFollowups()` maps one row per lead from the drop claim — [lib/data.ts](lib/data.ts) lines 1348–1366. The client book's stage actions never mention it either (no "bounce" in [lib/clients.ts](lib/clients.ts) or [lib/client-stages.ts](lib/client-stages.ts)).

**Owner-side follow-up tools after a claim**
- Web push "new lead" alert to the owner's phone after every claim, bursts grouped ("4 new leads") — [CLAUDE.md](CLAUDE.md) "New lead alerts"; `sendLeadAlert()` in [lib/push.ts](lib/push.ts).
- "Message today" lists: Just claimed (24h), Planning to come today, Ending soon (within 2 calendar days), Expired never came (7 days), each with a prewritten message opening the owner's own WhatsApp, and leads messaged in the last day drop off — [lib/followups.ts](lib/followups.ts) lines 7–90. Example: "Hi {name}, welcome! Your {reward} at {business} is ready. Want to book a slot this week?"
- For businesses on the new tabs, Message today is no longer on the main Customers screen: it sits under More → "Drop leads and follow-ups" (`/app/leads?view=drops`) — [app/app/(shell)/leads/page.tsx](app/app/(shell)/leads/page.tsx) lines 76–95, 149.
- Today shows a gold "A Tikka runs out soon / N Tikkas run out soon" card for unused Tikkas ending today or tomorrow — [components/today/TodayPage.tsx](components/today/TodayPage.tsx) lines 183–186, 315–317. There is no push for this: no "run out" wording in the 1pm or 6pm reminder senders (grep of `lib/*reminder*`, `lib/midday*`).
- Customers stage "New" (a Tikka to use) offers "Book them in" or a generic "Message" — [lib/client-stages.ts](lib/client-stages.ts) lines 89–95. Bring them back's "Claimed but never came" list has its own message ("Your reward from us is still waiting…") — [lib/bring-back.ts](lib/bring-back.ts).
- Review asks for typed-in numbers that redeemed: Leads shows "Ask for a review" from the owner's WhatsApp — [CLAUDE.md](CLAUDE.md); [app/app/(shell)/leads/page.tsx](app/app/(shell)/leads/page.tsx) line ~256.

### Inferences
- In practice the post-claim funnel is "owner-driven, Tikka-prompted": Tikka tells the owner who to message and drafts the words, but every touch costs the owner a tap per person. With 21 claims that's manageable; at 200 it isn't.
- The bounce-back is the weakest link: generated automatically, then invisible to the owner, the staff and (unless they reopen the old card link) the customer. That is consistent with 10 issued, 0 used (section 3).

### Gaps
- Whether owners actually use Message today: `followup_tap` events are logged but I did not query the database (read-only, live DB).
- Whether `get_followups` in the real (Supabase) path differs from the demo `getFollowups()` shown; I read only the `lib/data.ts` wrapper.

## 2. Which funnel stages Tikka automates, equips, or leaves to the owner

### Takeaway
Tikka automates the middle of the funnel (capture, the reveal moment, card assignment, the counter check, stamps, results) and gives the owner tools for follow-up and retention, but in page mode it automates almost nothing that reaches the customer afterwards. The top of the funnel (attention) and most referral are left to the owner's own status, Instagram and word of mouth; the marketplace, posters and Notify me exist but did not bring a single claim in the one measured drop.

### Cited Findings
| Stage | Automated by Tikka | Tool the owner must use | Left entirely to the owner |
|---|---|---|---|
| Attention / reach | Marketplace listing of open and upcoming drops (`marketplace_drops()`, [lib/market-db.ts](lib/market-db.ts)); drop band on the business page; OG share image | Per-channel links (source tracking), status and square images, drop QR and permanent poster ([app/q/[code]/](app/q/)), share scripts ([docs/share-scripts.md](docs/share-scripts.md), which tell owners to "Put the link in your WhatsApp and Instagram bio", line 102) | Getting anyone to look: posting status, Instagram, TikTok, printing posters, content creation. Notify me is closed in page mode ([app/api/notify/route.ts](app/api/notify/route.ts)) |
| Lead capture | Claim page, sealed card, server-dealt deck, "a good card early" (at least one Rare/Legendary in the first 3 claims, [lib/deck.ts](lib/deck.ts) `goodCardEarly()`), lead created per claim, future-drops tick on every page claim | Choosing an offer (36 templates, [docs/drop-templates.md](docs/drop-templates.md)), drop size and dates | Explaining the drop to followers |
| Conversion to a visit | Card page, "Book a time to use it" / visit plan, expiry, Today's "Tikkas run out soon" card, lead push | Message today, "Book them in", "Give more time", Bring them back "Claimed but never came" — all from the owner's own WhatsApp ([lib/followups.ts](lib/followups.ts), [lib/bring-back.ts](lib/bring-back.ts)) | Reminders to the customer (no channel in page mode) |
| Redemption | Counter check (6 digits), one used Tikka per WhatsApp per drop, "What did they spend?" ([lib/redeem.ts](lib/redeem.ts), [lib/spent.ts](lib/spent.ts)) | Staff type code and bill | — |
| Retention / repeat | Bounce-back card generated; loyalty stamps worked out automatically from paid visits ([lib/loyalty.ts](lib/loyalty.ts) header); rewards offered at Take payment (`applyRewards()`, [lib/loyalty-data.ts](lib/loyalty-data.ts)) | Sending each loyalty card by hand (`SendCard`, `cardMessage()`, "Send everyone their card"); Bring them back lists ([components/clients/BringBack.tsx](components/clients/BringBack.tsx)); stage actions (Book again, Message) | Telling customers about the bounce-back; any automatic "your reward is ready" message |
| Referral | Loyalty "Bring a friend" link (`?ref=<card token>`) credited when the friend books online and pays (`recordReferral()` is called only from [app/api/book-v2/route.ts](app/api/book-v2/route.ts) lines 81, 122); "Who sent them?" on owner-added bookings and walk-ins (`owner_record_referral()`) | Owner must send the card (which carries the friend line) | Any referral from a drop claimer: "Share my Tikka" has no reward; "Bring 3 friends" is specified ([docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) §6.3) but not built |
| Social proof (reviews) | Review prompt on the card page / booking pass after a visit; reviews shown on the business page and claim page ([lib/reviews-db.ts](lib/reviews-db.ts)) | "Ask for a review" buttons from the owner's WhatsApp | Getting customers to actually write one |
| Measurement | Drop results: spent vs gifts, new vs returning, sources, poster QR, share taps, came back ([lib/report.ts](lib/report.ts), [lib/stats-db.ts](lib/stats-db.ts)) | — | — |

- The December plan itself names the reach problem as Tikka's own: the "single best strategy" is setting up the most-followed businesses so their customers see Tikka; paid ads, invites and the marketplace are explicitly "not first" — [docs/PLAN_DEC_2026.md](docs/PLAN_DEC_2026.md) "Getting seen: the single best strategy".
- The loyalty card's design promise that "stamps add themselves" and "the receipt and booking pass carry the card link too, so most owners never press 'Send their card'" — [design/prototypes/loyalty.html](design/prototypes/loyalty.html) lines 140, 271. As built, only `/l/[token]` mentions loyalty among customer-facing routes; receipts (`lib/receipts*.ts`, `app/(site)/r`) and passes (`app/(site)/bk`) do not link the card (grep for "loyalty" in those paths found nothing).
- Loyalty needs Tikka Plus (`save_loyalty_program()` "needs Plus"); when Plus ends new stamps stop — [CLAUDE.md](CLAUDE.md) "The loyalty card"; [lib/loyalty.ts](lib/loyalty.ts) header.
- Loyalty stamps only count visits with money in at or above the owner's minimum; a used Tikka "stamps only with 'What did they spend?' filled in" — [CLAUDE.md](CLAUDE.md) "A used Tikka is a visit on the day it was redeemed".

### Inferences
- Drops and loyalty are two separate machines that barely touch: the drop's own repeat tool (bounce-back, 10% off within 30 days) and the loyalty card (stamps toward a free service) both target the second visit, with no link between them (the claim card doesn't show a loyalty card, the loyalty card doesn't know about the bounce-back). An owner running both gives two overlapping second-visit offers.
- The loyalty card only reaches a customer when the owner sends it; with no automatic channel, its retention effect depends on the same manual WhatsApp tapping as drop follow-up.

### Gaps
- Real usage of loyalty (programs on, cards sent, rewards used) is in the database, not the repo; not checked.
- Marketplace traffic and Notify me demand (pre-page-mode) are not recorded in the docs I read.

## 3. What the real numbers say, stage by stage

### Takeaway
Maril Kay's first drop shows Tikka is good at the middle (claim → visit about 48%, thank-you card about 53%) and weak at both ends: every claim came from her own channels (no marketplace, poster or friend claims), and none of the 10 bounce-backs were used, so the repeat stage produced nothing measurable. Bigger "wow" rewards converted worse than the simple ₦5,000 off, and no Legendary was claimed. Her Christmas drop repeats the thank-you that worked and makes the top cards conditional, which should hold visit rate but doesn't address reach or repeat.

### Cited Findings
**First drop ("Induction glam", ended 23 Nov 2026)**
- (requester) 50 cards, 21 claimed (all new leads), 10 came in (48% of claims), about ₦143,000 recorded spend with 3 visits at ₦0; thank-you ₦5,000 off brought 9 of 17 in; the Rare (a bundled reward) 1 of 4; no Legendary claimed; sources 13 WhatsApp, 8 direct; 10 bounce-backs (10% off next visit), none used.
- The repo's own record: "21 claims out of 50, 8 came in (all new customers), about ₦208,000 recorded in 6 days (₦143,000 typed at the counter + ₦65,000 paid by link)… Update 7 Dec 2026: 10 new customers came in (2 after the drop ended, on 27 and 30 Nov), ₦249,000 in the results (₦143,000 at the counter, ₦65,000 by payment link, ₦41,000 from a booking made with a Tikka), estimated reward cost ₦45,000", with a possible ₦15,000 double count, so "over ₦230,000" — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 16. So ₦143,000 is the counter-typed figure only; the 3 ₦0 visits are likely ones paid by link or booking, not free visits (inference; not confirmed).
- Day-one funnel on that drop: about 80 saw the post, about 65 opened, 6 claimed = 9% of opens, against a 20% target — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) line 25 and §0.
- Tier shares for drops up to 100: 4% / 16% / 80%, so a 50 drop has 2 Legendary, 8 Rare, 40 Thank-you — [docs/drop-templates.md](docs/drop-templates.md) lines 11–20. 21 claims split 17 Thank-you + 4 Rare + 0 Legendary (requester).
- Her drop ran before "a good card early" was built (December plan item 12, [lib/deck.ts](lib/deck.ts) `goodCardEarly()`); the deck was shuffled in chunks and dealt in order — [reports/Tikka drops dissected.md](reports/Tikka%20drops%20dissected.md) "Random order hides the best cards".

**Current Christmas drop** (requester): 40 cards = 2 Legendary "Free Christmas glam, photos + content video" if booked by 24 Dec, 6 Rare "Free photoshoot with your makeup" when paying for makeup from ₦21,000, 32 Thank-you "₦5,000 off any makeup"; 7 days; cards last 14 days. This matches the template split "On a 40 drop that's 2 Legendary, 6 Rare and 32 Thank-you" — [docs/drop-templates.md](docs/drop-templates.md) line 19.

### Inferences
Stage by stage (my reading; n = one drop, no statistical weight):
- **Attention/reach**: 21 sources = 13 WhatsApp + 8 direct, zero marketplace, poster or friend. Reach was entirely her own audience. The 80 → 65 → 6 day-one numbers say the audience was small (one status's worth) and most openers didn't claim.
- **Lead capture**: 42% of the deck claimed over the drop (21/50); 9% of openers on day one. Capture works for warm followers but the deck didn't sell out, so scarcity ("only 50") never bit.
- **Conversion to a visit**: 10/21 = 48%, above the kill-test's 30% ([docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md)). Two came after the drop ended (27 and 30 Nov), which is the 14-day card doing its job. The simple sure offer (₦5,000 off) converted 9/17 = 53%; the bundled Rare 1/4 = 25%. Small numbers, but it fits the earlier research that a clear sure discount beats a complicated "bigger" reward when the reward needs extra spending ([reports/Tikka drops dissected.md](reports/Tikka%20drops%20dissected.md), Gaertig & Simmons).
- **Value**: about ₦230,000+ in for about ₦45,000 of rewards, roughly 5× (or ₦143,000 counter-only, about 3×). Spend per visitor ≈ ₦23,000 on the conservative total.
- **Retention**: 10 bounce-backs, 0 used, at about 3 weeks after redemption for most (30-day validity, so some may still be open). Given section 1 (nobody is told about them), 0 is what the design predicts, not evidence that customers don't want a second visit.
- **Referral**: nothing measurable; no mechanism existed for drop claimers.
- **Christmas drop**: if it repeats the first drop's rates (42% of deck claimed, 48% come in), expect roughly 17 claims and 8 visits, most on the ₦5,000-off card. The Rare is now conditional on ₦21,000+ makeup (a genuine upsell, likely lower uptake, like last time's 1/4); the Legendary is free but has a hard 24 Dec booking deadline. "A good card early" means at least one of the 8 top cards goes in the first 3 claims, so the drop should at least produce one story worth sharing, which the first drop lacked. The 7-day window during her busiest season may also mean fewer slots for redemption, not fewer claims.

### Gaps
- Exact per-day claims, open counts and sources for the Christmas drop (live; not in the repo).
- Whether the 10 visitors came back at full price later (the "came back" number exists in results, [lib/report.ts](lib/report.ts), but I didn't see her value).
- Whether the 3 ₦0 visits were genuinely free (e.g. a no-purchase reward) or paid elsewhere.

## 4. What the earlier internal research concluded, and what it did not cover

### Takeaway
"Tikka drops dissected" (5 Dec 2026) and its notes concluded drops convert warm followers well but leak at the claim step and after the reveal, and that new faces come from friends, not more reach. "Tikka sales strategy" is about selling Tikka to businesses, not about the businesses' own customer funnel. Neither covered the loyalty card (built after them), the bounce-back's invisibility, the drop-to-loyalty handoff, reactivation of a business's existing client base, or review collection as a growth lever.

### Cited Findings
**Conclusions of reports/Tikka drops dissected.md**
- Drops work as "a nudge to people who were already halfway to booking": a reason, a deadline, a token — [reports/Tikka drops dissected.md](reports/Tikka%20drops%20dissected.md) opening and §1.
- Leaks: 9% open-to-claim; random dealing hid about 58% of the Rare/Legendary cards on a 21-of-50 drop; in page mode "nobody follows up except the owner by hand"; results undercounted booking money and mislabelled Plus drops — same report, "The funnel leaks…".
- New faces: build "bring one friend, rewarded when the friend comes in"; also neighbour swaps, area drop days, per-promoter links for WhatsApp TVs (₦1,000–₦10,000 a status post) — same report, "New faces come from friends…"; [research_notes/Tikka drops dissected/reach_and_sharing.md](research_notes/Tikka%20drops%20dissected/reach_and_sharing.md) takeaways 1–6.
- Second visit: turn the bounce-back into "a booked next visit at the counter"; booked first visits return 78% vs 39% for walk-ins (Boulevard vendor data); track 60-day full-price return — same report, "The second visit…".
- Build order (12 items): plain wording, early wow cards, results fixes, reminders without Meta, sell drops on customers who came in, claim → booking, bring one friend, per-promoter links, neighbour swaps, Notify me in page mode, drop-vs-last view, lawyer — same report, "What to build, in order".
- Built since then (from the repo): good card early, "Get a reward from {business}" wording, future-drops tick on every page claim, results fixes and share-tap counting, Today's "Tikkas run out soon" card — [CLAUDE.md](CLAUDE.md) "The December 2026 plan"; [components/today/TodayPage.tsx](components/today/TodayPage.tsx). Not built: bring-a-friend for drops, booked next visit at the counter, per-promoter links (partner codes exist for sign-ups only), Notify me in page mode, the "run out tomorrow" push.

**Conclusions of reports/Tikka sales strategy.md**
- Hand-sell set-up deposits to Ibadan makeup artists, one city and trade at a time; Tikka Plus second, sold with the makeup artist's drop result and the guarantee; target about 40 active businesses and 10 paying for Plus in 90 days — [reports/Tikka sales strategy.md](reports/Tikka%20sales%20strategy.md) opening.
- Its product changes are about activation (bio-link helper, DM reply, "Share my results" image), not the business's customer funnel — same report, "Eight small product changes".

### Inferences — what neither covered
- **The loyalty card at all** (built 6 Dec, after both reports): how drops feed it, the Plus gate, manual sending, the ₦0-visit stamping rule.
- **The bounce-back's visibility problem**: the drops report proposed upgrading it to a booked visit but did not note that it is missing from the counter screen, Message today and the client book.
- **Reactivation of the existing client base** (past customers who never claimed a drop): only "Bring them back" lists exist ([lib/bring-back.ts](lib/bring-back.ts)), and neither report evaluated them.
- **Review collection as top-of-funnel social proof**: reviews appear on the claim and business pages, but nobody measured review rates or whether reviews lift claim rates.
- **Content/attention generation for the owner**: the reports treat reach as given by the owner's status; neither looked at what Tikka could produce for owners to post (beyond the share images) or a posting rhythm.
- **Speed of follow-up**: lead push exists, but time-to-first-message and its effect on visit rate weren't studied.
- **Cross-drop and lifetime view**: a claimer who comes in, then becomes a regular, then a loyalty member — no one traced that path or its numbers.
- **Owner workload**: how many manual WhatsApp taps a drop of N creates.

### Gaps
- I did not reread every note in research_notes/Tikka sales strategy/; the summary rests on the report itself.

## 5. What is missing compared with a full client-acquisition system

### Takeaway
Against a full system (attract → capture → convert → retain → refer → reactivate, with social proof throughout), Tikka is strongest at capture and counting, partial at conversion and retention (owner-tapped tools, no customer-facing channel), and thin at attraction, referral from drops, and automatic reactivation. Most gaps trace to one cause, no message channel to customers in page mode, and one design choice, every customer touch goes through the owner's own WhatsApp.

### Cited Findings and gaps by stage
- **Attention/content**: Tikka supplies the link, status and square images and share scripts ([docs/share-scripts.md](docs/share-scripts.md); `/api/og/*`), and "Tell your customers" images for the business page ([CLAUDE.md](CLAUDE.md)). There is no content calendar, no prompt to post during a drop (the 1pm check-in suggests sharing the page only on a quiet day, [CLAUDE.md](CLAUDE.md) "The 1pm check-in"), no paid-reach option, and per-promoter drop links aren't offered. The marketplace has no proven traffic ([reports/Tikka drops dissected.md](reports/Tikka%20drops%20dissected.md), DealDey history).
- **Notify me / pre-launch interest**: closed in page mode ([app/api/notify/route.ts](app/api/notify/route.ts)), so scheduled drops can't build a waiting list.
- **Speed of follow-up**: the lead push is immediate ([lib/push.ts](lib/push.ts)) and Message today has a "Just claimed" bucket, but the list is now behind More → "Drop leads and follow-ups" for new-tab businesses ([app/app/(shell)/leads/page.tsx](app/app/(shell)/leads/page.tsx) lines 76–95). No push when Tikkas are about to run out; only an in-app card on Today ([components/today/TodayPage.tsx](components/today/TodayPage.tsx)).
- **Second visit**: bounce-back invisible to owner, staff and follow-up lists (section 1); not booked at the counter; not linked to the loyalty card.
- **Loyalty**: Plus-only; sent by hand; receipts and passes don't carry the card link despite the prototype ([design/prototypes/loyalty.html](design/prototypes/loyalty.html) line 271); a used Tikka stamps only if a spend was typed; no automatic "you're one visit from a reward" message to the customer (the owner gets `closeToReward()` sorting, [lib/loyalty.ts](lib/loyalty.ts) line 381).
- **Referral**: the loyalty friend link credits only online bookings through `/api/book-v2` or the owner's "Who sent them?" ([app/api/book-v2/route.ts](app/api/book-v2/route.ts)); drop claimers have no friend mechanic; "Bring 3 friends" spec unbuilt ([docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) §6.3); the "Bring a friend" template (`beauty-back-3`) is reward wording only, untracked ([docs/drop-templates.md](docs/drop-templates.md) line 52).
- **Reactivation**: "Bring them back" gives three lists (Haven't been back 60+ days, Birthdays, Claimed but never came) with one prewritten message each, sent one by one from the owner's WhatsApp ([lib/bring-back.ts](lib/bring-back.ts)); names for birthdays need Plus ([components/clients/BringBack.tsx](components/clients/BringBack.tsx) line 28). Drop-live alerts to opted-in past claimers are WhatsApp-only and off ([docs/PRD.md](docs/PRD.md) A3, A6). The "Expired, never came" follow-up message promises "Our next drop is coming soon" rather than an offer ([lib/followups.ts](lib/followups.ts)).
- **Reviews as social proof**: collection is built and limited to people who came in (rule 6, [CLAUDE.md](CLAUDE.md)), but asks are manual; no measure of reviews per drop shown to owners as a lever (listed as "recorded but never shown" in the drops report).
- **Owner's warm outreach**: every outbound touch (follow-up, review ask, loyalty card, bring-back, pass) opens the owner's own WhatsApp with text ready; no bulk send, no broadcast-list export beyond the Leads CSV.

### Inferences
- "Bring them back" is a useful list, not a reactivation system: no offer attached (unless the owner runs a "Bring customers back" drop), no sequence, no measurement of who came back after a message (follow-up taps are logged, results are not tied to them).
- The cheapest high-value fixes in reach of existing code: show the bounce-back on the counter's done screen and in Message today/Customers; put the loyalty card link on the claim card, receipts and passes as the prototype intended; a 6pm "N Tikkas run out tomorrow" push using the tomorrow-reminder plumbing; bring Message today back onto Customers during a live drop; let a used Tikka's ₦0 visit stamp when the money came by link/booking.
- The only structural fix for the customer-facing silence is Meta verification (WhatsApp mode); everything else is a workaround through the owner's phone.

### Gaps
- No data in the repo on how many follow-up messages owners actually send, review rates per drop, or loyalty-card sends and redemptions; all would need a read of the live database, which was out of scope.
- No evidence in the repo of marketplace or poster claims for any real drop.
