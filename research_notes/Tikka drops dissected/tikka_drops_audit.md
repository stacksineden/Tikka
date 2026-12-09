# Tikka drops dissected: internal audit of the drops product (code + docs, 5 Dec 2026)

Scope: how a drop works today end to end, what it records, what the owner sees, where the funnel leaks, and what's missing. Read-only audit of /Users/sarmueil/Desktop/tikka. Sources are repo files (paths relative to the repo root). No database was queried, so there are no live production numbers beyond what the docs quote.

Important context for every section: **production runs in page-claim mode** (`TIKKA_CLAIM_MODE=page`), because Meta's business verification for Tikka's WhatsApp number isn't done. Customers type a number on the page. Tikka never sends WhatsApp messages to those numbers, and Notify me is closed — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) §0 line ~27; [docs/LAUNCH.md](docs/LAUNCH.md) line 45 and unchecked line 55 "Meta Business verification"; [docs/ROADMAP.md](docs/ROADMAP.md) 0.1 unchecked; [lib/claim-mode.ts](lib/claim-mode.ts).

---

## 1. The full owner flow and claimer flow as built (production in page mode vs WhatsApp mode)

### Takeaway
The whole loop is built: builder, claim, reveal, card page, counter check, redeem, results, leads and follow-up. In production's page mode, though, the claimer side has none of its automated touches. There is no WhatsApp card delivery, no expiry or visit-day reminder, no thank-you or review message, no bounce-back message, no drop-live alert and no Notify me. What's left is the owner messaging people by hand from their own phone, plus the card page itself.

### Cited findings

**Owner flow**
- Builder steps are produced by `flowFor()`. A ready-made offer has 5 steps: goal → offer → cards → when → review. "Make my own" has 7: goal → offer → legendary → rare → thank_you → when → review — [lib/drop.ts](lib/drop.ts) lines 437–441; UI in [components/drops/SimpleBuilder.tsx](components/drops/SimpleBuilder.tsx) (1,200 lines) and [components/drops/TierStep.tsx](components/drops/TierStep.tsx).
- Goal screen: "What do you want this drop to do?" Choices are Get new customers (new customers only, 70% kept for them), Bring customers back, or Fill quiet days (adds weekday chips; codes work only on those days) — [docs/PRD.md](docs/PRD.md) B5; SimpleBuilder line 339.
- There are 36 ready-made templates: 9 each for Beauty & hair and Spa & wellness, 3 each for six other categories. Tier shares depend on drop size: up to 100 Tikkas is 4/16/80; 101–300 is 3/12/85; over 300 is 2/10/88. There is at least 1 Legendary and 1 Rare whenever the size allows — [docs/drop-templates.md](docs/drop-templates.md) lines 1–25. The Thank-you tier was rewritten on 17 Nov from small % offers to "free extra with any service" — [supabase/migrations/20261117160000_thank_you_rewards.sql](supabase/migrations/20261117160000_thank_you_rewards.sql) header.
- Rewards are written in plain words (44 characters max) with a condition (40 characters max). The words set the reward type — `LIMITS` in [lib/drop.ts](lib/drop.ts) line 116; `rewardFromText()`, `splitCondition()` lines 182–204.
- "How many, and when?" asks "About how many people see your posts or status?" and suggests half of the answer, rounded to the nearest 10, between 20 and 1,000 (`suggestDropSize()`). Owners can also pick quick sizes, a start time (now or a date), how long the drop is open (3/5/7/14/30 days) and how long each Tikka lasts (7/14/30 days) — SimpleBuilder lines 388, 706–736; [lib/drop.ts](lib/drop.ts) lines 52–56, 350.
- Drop check warnings are non-blocking: no purchase needed (no_purchase), long validity, empty thank-you, too big, no bounce-back, Legendary above 10%, tier order inverted — [lib/dropcheck.ts](lib/dropcheck.ts) lines 26–51; "These are suggestions. You can still publish" (SimpleBuilder line 1149).
- Publishing is gated by Tikka Plus since 3 Dec. Non-founding businesses need Plus (₦10,000/month, which includes one drop a month; extra drops are ₦5,000). Without Plus, `publish_drop()` answers `{kind:'plus'}` and the builder sends the owner to `/app/plus?drop=<id>`. The free first drop still works. Single drops and season packs are sold only to founding members — CLAUDE.md "Tikka Plus, round two"; SimpleBuilder lines 291, 430–432.
- After publishing, the drop dashboard shows a "Your drop is live" banner, a Share card (ShareKit: copy link, phone share sheet, status and square images, a drop-only QR "stops working when this drop ends"), a PosterNudge (the permanent counter poster now opens this drop) and the marketplace note — [app/app/(shell)/drops/[id]/page.tsx](app/app/(shell)/drops/[id]/page.tsx) lines ~95–110, 280–315; [components/drops/ShareKit.tsx](components/drops/ShareKit.tsx) lines 46, 92–119.
- In-drop actions: Add Tikkas, extend or end early (DropActions), Run it again (`/app/drops/new?from=<id>`), and a link to the claim page — dashboard page lines ~165–180.
- Redeem is check, then confirm. In page mode, staff type the last 6 digits read off the customer's WhatsApp profile, with 3 wrong tries a day and no override. Staff can mark New / Been here before and enter an optional bill — [docs/PRD.md](docs/PRD.md) B7; CLAUDE.md counter check paragraph.
- Follow-up happens from Leads. "Message today" offers prewritten messages for: just claimed, planning to come today, ending in 2 days, expired. They open the owner's own WhatsApp, and each tap logs `followup_tap` — [docs/PRD.md](docs/PRD.md) B8; [lib/followups.ts](lib/followups.ts) lines 54–86. Owners also get web-push lead alerts on new claims (`sendLeadAlert()`, CLAUDE.md).
- Seasonal "Run it again" nudges, e.g. "December is here. Your last drop brought 30 customers. Run it again?" — [lib/nudges.ts](lib/nudges.ts) lines 1, 37–42.
- Guarantee: a paid drop with fewer than 10 confirmed redemptions earns a free drop, once per business, with conditions — [lib/guarantee.ts](lib/guarantee.ts); [docs/PRD.md](docs/PRD.md) B5.
- With the new direction, drops moved behind More in the new tab bar (Today · Calendar · Customers · Money · More) — CLAUDE.md `NAV_NEW`.

**Claimer flow**
- Entry points:
  - The drop link `/d/[business]/[drop]?c=<source>`.
  - The permanent poster QR `/q/[code]`.
  - The business page drop band (passes `?c=card` after a business-card scan).
  - The marketplace.
  
  Sources: CLAUDE.md structure; [docs/PRD.md](docs/PRD.md) A5, A7.
- Beats: sealed → opening (1.25s) → front → claim → verifying → ready → hold 1.3s → flipping (0.7s) → revealed — [components/claim/ClaimFlow.tsx](components/claim/ClaimFlow.tsx) lines 15–19.
- In page mode the claim sheet asks for first name and WhatsApp number. The button reads "Get my reward". The trust line says "Only {business} sees your number." The future-drops checkbox shows **only if the drop has counter check on** (`(!onPage || counterCheck)`) — ClaimFlow lines 820–900, esp. 876. A typed number refused at claim gets notes such as "That number already has a Tikka from this drop" — lines 1033–1047.
- Revealed card: code, QR, terms, "Bring the phone with this WhatsApp. Staff will check it." In page mode (confirmed false), instead of "Also sent to your WhatsApp", the claimer sees **"Save my Tikka"**. That button opens wa.me so they send the card link to *themselves*, with "or screenshot this card" — ClaimFlow lines 650–670, 1123–1134.
- After the reveal: if the business takes bookings, "Book a time to use it" (opens the business page with `?tikka=`). Otherwise "When will you come in?" (visit plan, whose reminder runs only when `confirmed !== false`). Then "How was {business}?" stars once used — ClaimFlow lines 672–715.
- Main button after reveal: "Share my Tikka". It shares the card image file where the phone supports it, else the link. The text is "I got a Tikka from {business}. Every Tikka holds something: open yours." — ClaimFlow lines 400–412, 730–745.
- Bounce-back: redeeming creates the next-visit Tikka (`kind='bounce_back'`). Since 1 Dec the used card's page links to it, because page-mode claimers otherwise had no way to find it — [supabase/migrations/20261201100000_next_visit_on_card.sql](supabase/migrations/20261201100000_next_visit_on_card.sql) header; ClaimFlow lines 626–633, 723–729.
- Reviews in page mode: the card page polls `/api/card-status` so the stars appear at the counter. Leads offers "Ask for a review" from the owner's WhatsApp — CLAUDE.md page-claim paragraph.

**Page mode vs WhatsApp mode (what's off in production)**
- `enqueue_message()` never queues for unconfirmed claims. Drop alerts skip unconfirmed leads. Notify me is closed: `/api/notify` refuses when `claimMode()==='page'` — CLAUDE.md; [app/api/notify/route.ts](app/api/notify/route.ts) lines 23–24; [supabase/migrations/20261109100000_page_claims.sql](supabase/migrations/20261109100000_page_claims.sql) lines 7–55, 175–187 (typed numbers set `phone_confirmed=false` and also reset `marketing_opt_in=false`).
- WhatsApp-only touches per the spec: card delivered, card resent, expiry reminder (`tikka_expiry_reminder`), visit-day reminder (`tikka_visit_reminder`), thank-you + bounce-back + review link, Notify confirmation, drop-live alert, owner daily summary (`tikka_owner_daily`, also a WhatsApp template) — [docs/PRD.md](docs/PRD.md) A3. None of these reach page-mode claimers.
- The dashboard tells owners: "For now, customers claim on the page with their phone number. Claiming on WhatsApp is switching on soon." — dashboard page lines 283–291.

### Inferences
- In production, the drop funnel after the reveal depends on the claimer saving or screenshotting the card, and on the owner messaging people by hand. The PRD's own mitigations for "people claim but never come in" were the visit plan, one expiry reminder and Message today ([docs/PRD.md](docs/PRD.md) Risks). Of those, only the manual Message today works today.
- The marketing opt-in is hidden when counter check is off, and `claim_on_page()` resets it to false anyway. So page-mode drops build almost no re-marketable audience until claimers pass a counter check.

### Gaps
- Whether Meta verification has moved since the docs were written: no doc records a date. LAUNCH and ROADMAP items are still unchecked.
- The production value of `TIKKA_CLAIM_MODE` and whether Turnstile is on can't be read from the repo.

---

## 2. What the drop dashboard and report show the owner, and what data exists but isn't shown

### Takeaway
There is a results screen. A gold "Results" card leads with a headline by goal (e.g. "8 new customers · ₦208,000 recorded") and shows new vs been-before customers, recorded sales, paid online, estimated reward cost, Tikka fee, cost per customer and came back. It also has a 7-step funnel, by-source rows, Tikkas left and a live feed. It has three accuracy gaps:
- It misses money taken through bookings made with a Tikka.
- It labels Plus drops as a "Free drop".
- Its funnel says "Continued to WhatsApp" in page mode.

Several recorded signals are never surfaced.

### Cited findings
- **Headline tiles:** "This drop brought in ₦X" (or Redeemed), Claims (% of drop), Tikkas left, Time left / Opens / Ended — dashboard page lines ~112–122.
- **Results card** rows: customers who came in (new · been before), recorded sales ("What staff typed at the counter"), paid online (pay links for this drop's Tikkas), estimated reward cost (free items without a cost aren't counted), Tikka fee, cost per customer (or per new customer), spent beyond the reward, came back (next-visit Tikkas used) — [components/drops/ResultsCard.tsx](components/drops/ResultsCard.tsx); maths in [lib/report.ts](lib/report.ts) `dropReport()`. Headline by goal: lib/report.ts lines ~75–82.
- **New vs returning** at redemption comes from `claims.customer_status` as marked at the counter (preselected from lead history). At claim it comes from `is_new_lead` (`new_claimers`) — [supabase/migrations/20261024130000_drop_stats.sql](supabase/migrations/20261024130000_drop_stats.sql) `get_drop_stats` / `get_drop_report_data`.
- **Funnel "Where people drop off":** Opened the link → Tore open the wrapper → Tapped Claim → Continued to WhatsApp → Claimed → Redeemed → Followed up. Each step shows a % of the previous one, plus "Opened but didn't claim", New · returning, views after sell-out (with a suggested next size) and Notify waiting — [lib/dashboard.ts](lib/dashboard.ts) lines 27–45; dashboard page lines 190–240.
- **Unique views** are counted by `visitor_hash`, which is salted daily, so a person returning on another day counts again — drop_stats.sql header comment.
- **By source:** WhatsApp status, Instagram, QR, website, ads, plus any other source seen. Each shows opened · claimed · rate with its own link and QR. `qr_by_poster` is computed by the RPC and mapped in [lib/stats-db.ts](lib/stats-db.ts), but the dashboard page doesn't render it (the page only maps `stats.bySource`) — dashboard page lines 33–39, 88–92, 242–254.
- **Live feed:** grouped view bursts, claims (first name + tier), redemptions with amount, reviews — [lib/stats-db.ts](lib/stats-db.ts) `dbDropFeed`.
- **Bug: page-mode funnel label.** In page mode the claim submit fires the `claim_continue` beacon (ClaimFlow line 278), but the funnel labels it "Continued to WhatsApp" ([lib/dashboard.ts](lib/dashboard.ts) line 33). That's misleading in production.
- **Bug: Plus drops shown as free.** `get_drop_report_data` maps voucher source pack → pack, guarantee → earned, admin → gift, paid → paid, and **everything else → 'free'**. Plus vouchers (`drop_vouchers.source='plus'`, added 24 Dec migration) therefore show "Free drop" as the Tikka fee, and cost per customer leaves out the Plus cost. This is the only definition of the function (no later migration redefines it) — drop_stats.sql lines ~85–95; grep shows `get_drop_report_data` only in that migration and lib/stats-db.ts.
- **Gap: booking money is missing from results.** Recorded sales = sum of `claims.bill_amount_kobo`, plus `drop_paid_online` (pay links) — lib/stats-db.ts `dbDropReport`. Since 30 Nov, a Tikka with a booking hides "What did they spend?" at the counter ("the money is on the booking") — CLAUDE.md "Book them in for a Tikka". So deposits and bills on bookings made with a Tikka are **not counted** in the drop's results. Booking-first businesses (the new direction) will see under-reported drop revenue.
- **Recorded but not shown on the drop dashboard:**
  - Event types `sold_out_view`, `notify_subscribed`, `poster_scan`, `reviewed`, `followup_tap` exist ([supabase/migrations/20261023120000_drops_and_claims.sql](supabase/migrations/20261023120000_drops_and_claims.sql) line 189). Only view, unwrap, claim_tap, claim_continue, claim_completed and redeemed are used in stats.
  - Visit plans (`planned_visit_date/part`) are shown in Leads but not as a "coming this week" count on the drop.
  - Review count and average for the drop appear only in the feed.
  - Counter-check outcomes (`counter_checks`: came but couldn't redeem, repeats blocked) are admin only by design (CLAUDE.md).
  - `audience_band` / audience views typed in the builder are not compared with actual views.
  - Time-to-redeem, redemptions by tier, and expired-unused counts are not shown.
- **No cross-drop comparison:** the drops list shows per-drop status, claims, redeemed and recorded sales ([docs/PRD.md](docs/PRD.md) B4). There's no trend or "this drop vs last" view. `sizeAdvice(last)` uses only the last drop's numbers for sizing ([lib/drop.ts](lib/drop.ts) line 517).
- Spark's "read on this drop" is a coming-soon teaser card on the dashboard — dashboard page lines ~186–194.

### Inferences
- The results card already gives the "money in vs cost" story the owner needs to rebuy. Fixing the Plus fee label and folding in booking money (deposits plus collected balances for bookings with `p_claim`) are the most important accuracy fixes, because results are the sales argument for paying.
- Renaming the funnel step in page mode ("Entered their number") is a one-line fix in `funnel()` given `claimMode()`.

### Gaps
- I couldn't verify whether a later migration added `plus` handling under a different function name (none found by grep).
- I didn't inspect the drops list page code to confirm which per-drop numbers are actually rendered.

---

## 3. Sharing tools, referral mechanics and repeat loops

### Takeaway
Sharing is all owner-pushed: a link per channel, status and square images, a drop-only QR, the permanent poster and the marketplace. The only claimer-side mechanism is a plain "Share my Tikka" button with no incentive. There is no referral or share-to-unlock mechanic: "Bring 3 friends" is specified but not built. The repeat loop is the bounce-back (next-visit Tikka) plus manual follow-up. Notify me and drop-live alerts, the automated re-engagement loops, are off in page mode.

### Cited findings
- ShareKit: copy link, `navigator.share` with "{title}: claim a Tikka", downloadable status (1080×1920) and square images (`/api/og/status`, `/api/og/square`), and a drop-only QR PNG — [components/drops/ShareKit.tsx](components/drops/ShareKit.tsx) lines 41–119; dashboard page line ~300.
- Per-channel tagged links and QRs (`?c=wa|ig|qr|web|ads`) — dashboard page lines 33–39, 88–92.
- Permanent QR posters (`/q/[code]`) always open the live drop, and a print kit (A4, A5, table tent, sticker) is available. PosterNudge lets the owner put this drop's best reward on the poster — [docs/PRD.md](docs/PRD.md) A7; [components/drops/PosterNudge.tsx](components/drops/PosterNudge.tsx).
- Marketplace: drops show by default ("Your drop is on the marketplace, where people across Nigeria can find it") — dashboard page lines ~306–312. The homepage became a business search with drops behind a button ("Offers near you") — MEMORY "Customer-first homepage"; [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 50, 186. The PRD froze the marketplace: "Kept as built during the pilot; no new features" — [docs/PRD.md](docs/PRD.md) decisions table.
- Share scripts for owners still say "Claim it on WhatsApp" and "Tap here and press 'Notify me'". Both are wrong in page mode, where Notify me is closed — [docs/share-scripts.md](docs/share-scripts.md) "When the drop is close", "When the drop is live".
- The founder's own note says strangers don't understand the link preview and share text ("A Tikka from {business} … Tear it open", "Every Tikka holds something"). The proposed fix is "Free gift from {business} … giving away {n} free gifts, like {top reward}". It is **not done** — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 102 (files: `app/(claim)/d/[business]/[drop]/page.tsx`, `lib/og-art.tsx`, `components/claim/ClaimFlow.tsx`).
- "Bring 3 friends, get a new Rare Tikka" is fully specified: personal link, progress, held-back Rares, six cheating locks, "claims multiply by about 2.5" as a rough estimate. Status is NEXT and **not built**: no code matches — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) §6.3 lines 417–436; grep over lib/app/components/supabase found nothing. It is also an open lawyer question (§5.10 item 5, line 385). The PRD lists bring-a-friend as "Out of version one" — [docs/PRD.md](docs/PRD.md).
- A "Bring a friend" *template* exists (beauty-back-3: "Free service for your friend…"). It is only reward wording, with no tracking — thank_you_rewards migration.
- Repeat loop: the bounce-back is on by default (`DEFAULT_BOUNCE_BACK` 10% off next visit, 30 days) — [lib/drop.ts](lib/drop.ts) line 306. Its CTA "Book your next visit" is shown on the bounce-back card, which is deliberately not shareable — ClaimFlow lines 731–736. The report counts "Came back" — lib/report.ts.
- Re-engagement after the drop: drop-live alerts go to Notify-me subscribers and opted-in past claimers ([docs/PRD.md](docs/PRD.md) A3, A6), all WhatsApp, so they're off in page mode. What remains is the seasonal "Run it again" nudge to the owner ([lib/nudges.ts](lib/nudges.ts)) and Message today.
- Other growth mechanics in the plan but unbuilt: gifts / gift cards (§6.1–6.2), paid Tikkas inside drops (§6.4), joint drops, paid marketplace spots, brand-funded drops (§7) — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) headings lines 391–476.

### Inferences
- The goal "Get new customers" is, per Tikka's own docs, "the weakest today. Tikka converts the owner's own audience; it doesn't bring new eyes yet" ([docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) line 20). Without a referral loop, a drop's reach is capped by the owner's status views (80 views → 65 opens in the first drop).
- "Share my Tikka" sends a picture of someone else's reward with gambling-adjacent words ("Every Tikka holds something"), and the sharer gets nothing for it. It's a weak incentive.

### Gaps
- No data exists on how often "Share my Tikka" is used. It's not one of the PostHog `EVENTS` (PostHog is loaded only under /app, never on public pages: CLAUDE.md analytics), and there's no share event type in `events`.

---

## 4. Real usage evidence

### Takeaway
There are two real drops in the docs. The founding makeup artist's drop showed the model can pay: 21 of 50 claimed, 8 came in (all new), about ₦208,000 recorded against about ₦35,000 in rewards. Day-one conversion from opening to claiming was 9%, below the 20% kill-test target. Divora Beauty's self-built drop got 3 claims in 3 days.

### Cited findings
- First drop, day one (16 Nov): about 80 views on the owner's post → about 65 opened the link (81%) → 6 claimed (9% of opens). The founder's read: "People are lost between opening and claiming. The offer isn't strong enough, and with a 2/10/88 mix, 6 claims most likely produced no Rare or Legendary" — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) lines 22–27.
- First business's full drop (ended 23 Nov): 21 claims of 50, 8 came in (all new customers), about ₦208,000 recorded in 6 days (₦143,000 typed at the counter + ₦65,000 by pay link), rewards cost about ₦35,000, about 4 more still due. She planned a paid December drop at ₦10,000 — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 16.
  - Derived: 42% of the drop claimed. Visit rate 8/21 = 38%, above the 30% target ([docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) kill test lines 29–38).
- Second business (Divora Beauty, Ibadan): 40% off in December ×5, 20% off ×3, free toe-nail painting for everyone else, 50 Tikkas. 3 claims after 3 days. "Weak offer (no 'wow' reward, the bigger discount was the more common one, 'in December' delays it) and little sharing" — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 18. The inverted tiers in that drop (the bigger discount as the more common card) are now caught by the `tier_order` drop-check warning ([lib/dropcheck.ts](lib/dropcheck.ts) line 51).
- "Most businesses that contact us come for the free website, not drops. Owners didn't understand 'drop'." — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 19. The guidance is to tell owners "discount" with "free extras", never "drop", "Tikka" or "claim" — line 88.
- The kill test (judged after 10 free drops): claim rate 20%+, visit rate 30%+, ₦ brought in more than 5× the drop price, at least 3 of 10 paying for a second drop within 30 days — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) lines 29–45.

### Inferences
- The visit and money metrics from the one strong drop pass (₦208k vs a ₦10k price is about 20×). Claim conversion is the weak step, so the opening-to-claim gap (offer clarity, wording, the sealed mechanic, typing a number) is where leverage lies.
- Only 2 drops: no statistical weight.

### Gaps
- No per-step funnel numbers (tore / tapped / continued) are recorded in the docs for either drop. They would be in production `events`, which this audit didn't query.
- No data after 25 Nov in the docs: the December paid drop's outcome is unknown.

---

## 5. Friction points and risks

### Takeaway
The main frictions:
- Wording strangers don't understand.
- A sealed, randomised reward whose best cards may never be handed out on small, unfilled drops.
- Page-mode trust problems (typed numbers, a counter check needing the claimer's own phone, screenshot-to-save).
- A gambling-adjacent mechanic that depends on copy discipline.
- A new Plus paywall in front of publishing.

### Cited findings
- **Random tier assignment and unclaimed "wow" cards.** The deck is shuffled at publish in chunks of 50 (`buildDeck`, `CHUNK = 50`) and handed out in `position` order — [lib/deck.ts](lib/deck.ts) lines 51–86; [supabase/migrations/20261023120000_drops_and_claims.sql](supabase/migrations/20261023120000_drops_and_claims.sql) lines 87–100, 413. On a 50-Tikka drop the whole deck is one chunk, so each Legendary or Rare sits at a random position. With 21 of 50 claimed, about 58% of the Rare and Legendary stock is never given. With 3 of 50 claimed, almost none is. The founder's own explanation of the 9% claim rate was that early claims produced no Rare or Legendary ("nothing worth talking about") — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) line 25.
- **Gambling-adjacent mechanics.** Sealed packs, a hidden tier, a rarity reveal with confetti and "Legendary hunt" marketplace rows ([docs/PRD.md](docs/PRD.md) A1, A5). These are mitigated only by the banned-words rule (CLAUDE.md rule 8) and by "nobody leaves with nothing" thank-you cards. Whether "do something to get a better reward" needs approval as a promotion is an open lawyer and roadmap question — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) line 385 (roadmap 0.3).
- **Steps and taps to claim (page mode):** tear (tap) → wait 1.25s → read the front → "Get my reward" → type first name + number → submit (up to 4s Turnstile wait) → hold 1.3s → flip → save or screenshot. That's about 5 taps, 2 fields and 2 timed waits before the reward is visible — ClaimFlow lines 250–262, 266–290, 360–380.
- **The reward is hidden until after the number is given.** The front shows "What's in this drop" (up to three rewards), but which one you get is revealed only after claiming — [docs/PRD.md](docs/PRD.md) A1.
- **Page-mode trust and verification friction:**
  - Typed numbers are unverified, so the counter check makes staff read the last 6 digits from the customer's own WhatsApp profile, with no override and 3 tries a day.
  - Claimers are warned 3 times ("Staff will check this number on your WhatsApp before you get your reward").
  - A customer without their phone is turned away until another day.
  
  Sources: ClaimFlow lines 863–867; [docs/PRD.md](docs/PRD.md) B7.
- **Card not delivered.** In page mode the claimer must self-send or screenshot ("Save my Tikka"). There is no reminder, so forgotten Tikkas expire silently — ClaimFlow lines 1123–1134; §1 above.
- **Copy mismatch:**
  - The dashboard funnel says WhatsApp.
  - Share scripts say "Claim it on WhatsApp" and "press Notify me".
  - The scheduled-drop banner tells owners "Share the link now so people can tap Notify me" (dashboard page line ~100), but Notify me is closed in page mode.
- **Wording.** "Drop", "Tikka", "Tear it open" and "Every Tikka holds something" are not understood by owners or by strangers — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) lines 19, 88, 102.
- **Paywall.** Since 3 Dec, a non-founding business's second drop needs Plus (₦10,000/month) before publishing. The draft is saved and the owner is sent to `/app/plus?drop=` — CLAUDE.md; SimpleBuilder line 291. That adds a purchase decision at the moment of intent.
- **Drop size default.** A first drop starts at 200 ([docs/PRD.md](docs/PRD.md) B5) unless the audience question is answered. "194 of 200 left" looks dead — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) line 209.
- **Results undercount** for bookings (§2), which weakens the rebuy argument.
- **Fraud surface in page mode:** multiple typed numbers per person. This is mitigated by one Tikka per browser per drop, rate limits, the 6-digit check, and "one used Tikka per WhatsApp per drop" — CLAUDE.md page-claim and counter-check paragraphs.

### Inferences
- On small drops that don't sell out, random order works against the story the mechanic depends on (someone getting the Legendary and telling friends).
- Every automated nudge that would recover claimers who don't come back waits on Meta. That makes the WhatsApp dependency the single largest structural risk to the visit rate on future drops.

### Gaps
- No measured tap-to-claim times or abandonment by beat beyond the funnel counts (not in the docs).

---

## 6. Missing pieces and quick wins the existing code makes easy

### Takeaway
Several fixes reuse code that already exists: correct the copy and the funnel label in page mode, fix the Plus fee in the report, count booking money in results, guarantee early wow cards, show `qr_by_poster`, add a share event, and use web push and the owner's own WhatsApp in place of the missing automated messages. Bigger missing pieces: a referral mechanic, a Notify-me alternative in page mode, a claimer reminder channel, and cross-drop results.

### Cited findings (each anchored to existing code)
1. **Funnel label in page mode.** `funnel()` hard-codes "Continued to WhatsApp" — [lib/dashboard.ts](lib/dashboard.ts) line 33. Pass `claimMode()` (already imported in the dashboard page) and say "Entered their number".
2. **Plus fee in results.** Add `when v.source = 'plus'` to `get_drop_report_data`, and a `plus` label in `FEE_LABEL` — [supabase/migrations/20261024130000_drop_stats.sql](supabase/migrations/20261024130000_drop_stats.sql); [lib/report.ts](lib/report.ts).
3. **Booking money in drop results.** Sum deposits and collected payments on bookings with a claim (`add_booking(p_claim)`, `book_for_claim()`) next to `drop_paid_online` — [lib/stats-db.ts](lib/stats-db.ts) `dbDropReport`; CLAUDE.md "Book them in for a Tikka".
4. **Front-load or guarantee wow cards on small drops.** `buildDeck` already supports chunking (`chunk` param, [lib/deck.ts](lib/deck.ts) line 63). A smaller chunk, or placing at least one Rare in the first ~10 positions, makes early claimers see Rares. The server still decides (rule 1).
5. **"Free gift" wording** for the link preview, share text and OG image is already drafted — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 102. Update [docs/share-scripts.md](docs/share-scripts.md) to drop "on WhatsApp" and "Notify me" while in page mode.
6. **Show `qr_by_poster`** on the dashboard. The data is already returned (`qrByPoster` in [lib/stats-db.ts](lib/stats-db.ts)), as the PRD requires ("QR broken down by poster", B6).
7. **Unused event types.** `poster_scan`, `sold_out_view`, `notify_subscribed` and `followup_tap` exist in the `events` check constraint. Adding a `share` event (or reusing one) would measure "Share my Tikka".
8. **Reminders without Meta.** Page-mode claimers can't get WhatsApp messages. Options with existing pieces:
   - Owner "Message today" already lists "ending in 2 days" ([lib/followups.ts](lib/followups.ts)).
   - Tomorrow's-appointments push already exists for owners (CLAUDE.md, `/api/cron/reminders`). A "3 Tikkas run out tomorrow, message them" push to owners would reuse `sendLeadAlert`-style plumbing.
   - Today already warns about Tikkas running out today or tomorrow (CLAUDE.md).
9. **Opt-in in page mode.** Show the future-drops box on every page claim (it's hidden unless counter check is on, ClaimFlow line 876). It is stored and honoured once confirmed at the counter.
10. **Notify me in page mode.** It's closed because it needs WhatsApp ([app/api/notify/route.ts](app/api/notify/route.ts)). A web-push or typed-number waitlist could reuse the bookings waitlist pattern (`joinWaitlist()`, CLAUDE.md Stage 3) so scheduled drops collect interest.
11. **Referral / bring 3 friends.** Spec is ready ([docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) §6.3). It reuses the bounce-back issuance (`kind='bounce_back'` style new card), the counter check and `is_new_lead`. Blocked on the lawyer question.
12. **Cross-drop and next-drop view.** `sizeAdvice(last)` and `suggestNextSize` already compute from the last drop. A "Drop 1 vs Drop 2" results comparison and "audience you said vs people who opened" (`audience_band` is stored) are cheap.
13. **Owner feedback after each drop** (3 questions) is designed but on hold — [docs/NEW_DIRECTION.md](docs/NEW_DIRECTION.md) line 105.
14. **Gift Tikkas** for December and Valentine's run on existing pay links — [docs/REVENUE_PLAN.md](docs/REVENUE_PLAN.md) §6.1–6.2.

### Inferences
- Items 1, 2, 5, 6 and 9 are copy or single-query changes. Items 3, 4 and 8 are small server changes that directly target the measured weak points: claim conversion, rebuy evidence and visits.
- The highest-leverage missing piece for the "new customers" goal is a referral loop. The highest-leverage piece for visit rate is any claimer reminder channel, which today means Meta approval.

### Gaps
- I haven't verified whether the drops list ("Run it again", per-drop numbers) and the guarantee cron are live in production. Code exists ([lib/guarantee.ts](lib/guarantee.ts)), but the cron schedule state is in Supabase, not in the repo.
