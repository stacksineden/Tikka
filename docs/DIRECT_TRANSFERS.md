# Pay the business directly (bank transfer, owner confirms)

Decided 14 Dec 2026: deposits and payment links can be paid by bank transfer straight to the
business's own account. Tikka takes 0% and never touches the money. The business gets it the same
minute. Tikka can't see a transfer arrive, so the **owner confirms it** with one tap, and the
booking (or payment link) completes from that tap. Tikka Plus stays the business model.

Paystack stays for three things only: checking the account name with the bank when it's added,
card payments for owners who switch them on, and the old links and bookings made before this.

This plan is written for building. The decisions are in §11.

---

## 1. The whole journey, in one picture

```
Customer                          Tikka                               Owner
────────                          ─────                               ─────
picks a service + time  ───────▶  holds the time (30 min)
sees "Send exactly ₦10,000 to
Moniepoint · 8123456789 ·
Maril Kay Beauty" + Copy
sends it in their bank app
taps "I've sent it"     ───────▶  holds the time until the owner      push: "Ada says she sent ₦10,000
                                  answers; pass: "Waiting for          for Knotless braids, Sat 10am.
                                  Maril kay to confirm"                Check your bank."
                                                                       opens Today → "Check these payments"
                                                                       ┌ Got it ─────────▶ booked, deposit recorded
                                  pass turns "You're booked ·          │                  (transfer, today), alert,
                                  deposit received" (live)             │                  receipt, Money, loyalty
                                                                       └ Not received ──▶ pass says so, with a
                                                                                          button to message them
```

The same happens on a payment link: the link page shows the account, "I've sent it", the owner
confirms, the link is paid.

---

## 2. What the customer sees

### Booking sheet (BookingFlow), the pay step

Today: "Pay ₦10,000" → Paystack. New, for a business paid by transfer:

- **"Send ₦10,000 to book"** and, below it, a card:
  - Bank: **Moniepoint**
  - Account number: **8123 456 789** with **Copy**
  - Account name: **Maril Kay Beauty**, with the "ID checked by Tikka" seal and "The name matches the
    ID Tikka checked" (the account name is the one the bank gave when it was added, §5).
  - "Send exactly ₦10,000." (as today's transfer line)
  - "In the transfer note, write **BK-ACDEF7**" (the booking's ref, so the owner can match it).
- **"I've sent it"** (big button). Under it: "Your time is held for 30 minutes while you send it."
- The no-refund and 24-hour lines stay as they are, before the button.
- **Pay it all now** stays: it just changes the amount on the card.
- If the business also takes cards (§7), a quiet second button: "Pay by card instead (+ fee)".

The account details appear only **after** the customer has picked a time and typed their name and
WhatsApp number (the hold exists). The business page never shows the account number, so it can't be
scraped from the public page.

### The pass (`/bk/[token]`)

New states, on top of today's:

| State | Pass says | Buttons |
|---|---|---|
| Held, not sent yet | "Send ₦10,000 to finish booking" + the account card | I've sent it |
| Sent, waiting | "Waiting for Maril kay to confirm your ₦10,000. Most businesses confirm within an hour." | Message Maril kay |
| Confirmed | "You're booked · ₦10,000 deposit received" (as today after Paystack) | as today |
| Not received | "Maril kay hasn't seen your ₦10,000 yet. Send them your transfer receipt on WhatsApp." | Message Maril kay · I've sent it again |
| Hold ran out, never sent | "This time wasn't kept" (as today's expired hold) | Book again |

The pass checks for changes every few seconds while it waits (like `/api/card-status`), so it turns
to "You're booked" in front of them when the owner taps Got it.

### Payment link page (`/pay/[token]`)

The same account card, amount and "I've sent it". States: open → sent, waiting → paid (receipt link,
as today) or not received.

### Messages from Tikka to the customer

None (Tikka's WhatsApp isn't connected, and page-claim mode stays). The pass is the customer's
screen. After Got it, the owner gets a **Tell Ada on WhatsApp** button with the pass link, from their
own WhatsApp, as Calendar's Send pass does today. When Tikka's WhatsApp is connected later, the
confirmation can go automatically.

---

## 3. What the owner sees

### The alert

A web push to the owner's phones the moment the customer taps "I've sent it" (owners only, never
staff; same phones as booking alerts):

> **Check your bank: ₦10,000 from Ada**
> For Knotless braids, Sat 10am. Ref BK-ACDEF7. Tap to confirm.

Tapping opens Today with the sheet open on that payment.

### Today: "Check these payments"

A card at the top of Today while any are waiting (oldest first):

> **Check these payments · 2**
> Ada · ₦10,000 · Knotless braids, Sat 10am · sent 12 min ago · ref BK-ACDEF7
> [Got it] [Not received]

- Above the buttons, always: **"Check your bank app balance, not an SMS or a screenshot."** Fake
  credit alerts and fake receipts are the commonest trick played on Nigerian sellers, and the owner's
  own bank app is the only proof.
- **Got it**: one tap. "Saved. Ada's booking is confirmed. ₦10,000 deposit by transfer." Then
  **Tell Ada on WhatsApp**.
- **They sent a different amount** (small link): how much? Less than the deposit → it's recorded as
  what they paid, the booking is confirmed (the owner chose to accept), and the rest stays on the
  bill. More → it counts towards the bill (the existing deposit-raises-price rule).
- **Not received**: "Did you check the right account? Transfers can take a few minutes." then
  confirm. The time stays held for 2 more hours for the customer to sort it out, then it's freed.

The same card shows on Calendar for that booking ("Payment to check"), and Money lists waiting
transfers above Payment links.

### Reminders

If the owner hasn't answered: a push again after 30 minutes, then 3 hours, then the next morning at
8:00 WAT (from the 5-minute outbound cron). A customer waiting on a confirmation is the one bad
moment in this design, so the reminders matter.

### Who can confirm

Owners only. Staff never see money (rule 4, and Calendar's money lines are already owner-only).

---

## 4. Database

All changes are additive. Nothing existing is renamed or removed.

### 4.1 The account

`business_payouts` keeps the Paystack fields and gains:

- `account_number text` (10 digits, NUBAN). **New: Tikka keeps the full number**, because customers
  must see it. Today Tikka keeps only the last 4 (privacy policy says so; §9).
- `subaccount_code` becomes nullable: a transfer-only business needs no Paystack subaccount.
- `name_checked_at timestamptz`: when the bank confirmed the account name (`resolveAccount()`).

`save_payout()` (server only, owner checked) takes the full number. The name check with Paystack
stays: the owner types the number, the bank returns the name, the owner confirms it. That name is
what customers see.

**Existing accounts** have no full number. A one-off server script asks Paystack for each subaccount
(`GET /subaccount/:code` returns the account number) and fills it in, after the founder sees the
list. Any it can't fill: Get paid asks the owner to type the number again.

### 4.2 How a business is paid

`business_payments` gains `method text not null default 'transfer' check (method in ('transfer',
'card', 'both'))`.

`private.payments_problem()` is unchanged: ID approved, Verified, not suspended, not demo. The ID
check is what makes showing an account number safe, so it stays the gate.

### 4.3 Bookings

Today a hold is `status = 'held'` with `hold_expires_at`, and `private.booking_counts()` keeps the
time taken while `hold_expires_at > now()`. Transfers reuse this exactly:

- New columns: `pay_by text check (pay_by in ('paystack', 'transfer'))`,
  `transfer_sent_at timestamptz`, `transfer_answer text check (transfer_answer in ('received',
  'not_received'))`, `transfer_answered_at timestamptz`, `transfer_answered_by uuid`, and a snapshot
  of the account shown (`transfer_account jsonb`: bank, number, name), so an owner changing banks
  later never changes what a customer was told.
- `book_time_v2()`: when the business is paid by transfer, the hold is **30 minutes** instead of 10,
  and the answer carries the account snapshot and `pay_by = 'transfer'`. Prices, deposit rules,
  no-show full price and Pay it all now are unchanged.
- **`mark_transfer_sent(p_token)`** (server only, rate-limited by `/api/book-v2/sent`): only a held
  transfer booking; sets `transfer_sent_at` (first tap only) and pushes `hold_expires_at` to
  **now + 7 days** (in practice "until the owner answers"). Sends the owner alert.
- **`answer_transfer(p_booking, p_received boolean, p_kobo int default null)`** (owner only):
  - received → `record_booking_deposit(…, 'transfer', paid_at = now())` (the function that already
    records deposits by hand), `status = 'booked'`, `hold_expires_at = null`, then the existing
    booking alert path, loyalty and receipts. `p_kobo` is the different-amount case.
  - not received → `transfer_answer = 'not_received'`, `hold_expires_at = now() + 2 hours`.
  - Idempotent: a second answer returns the first.
- **`waiting_transfers()`** (owner only): held transfer bookings with `transfer_sent_at` and no
  answer, plus payment links in the same state, for Today, Calendar and Money.
- The existing **Didn't finish paying** list (`unpaid_holds()`) includes transfer holds that ran out
  without "I've sent it", so the owner can still say "They paid" (some customers send and never tap).
  Its Got it uses `answer_transfer()` while the time is still free, else asks to pick another time.

### 4.4 Payment links

`pay_links` gains the same: `pay_by`, `transfer_sent_at`, `transfer_answer`, `transfer_answered_at`,
`transfer_answered_by`, `transfer_account jsonb`; `subaccount_code` and `paystack_mode` become
nullable. `mark_link_sent(p_token)` and `answer_link_transfer(p_link, p_received, p_kobo)` mirror the
booking ones; received sets `status = 'paid'`, `paid_kobo`, `paid_at`, `fee_kobo = 0`,
`tikka_kobo = 0`, so the ledger, receipts, "Paid online" at the counter, balances and pay-link-as-
deposit all work unchanged.

### 4.5 Tests

One database test file (next number): the hold lasts 30 minutes, "I've sent it" keeps it, two
customers can't take the same time, received books it once (twice is the same answer), not received
frees it after 2 hours, only the owner can answer (staff and strangers refused), the account snapshot
never changes, payment links the same, `admin_forget_person()` still deletes it all. Unit tests for
the wording and the amount rules.

---

## 5. Safety: the account number

Showing an account number to strangers is the one real risk. What stops misuse:

1. **ID approved first.** No account is ever shown until Tikka admin approved the owner's ID
   (`business_kyc`), as payments today.
2. **The name comes from the bank**, not from the owner. Customers see what the bank says.
3. **Admin sees a name mismatch** between the ID and the bank account (already in /admin → ID checks).
4. **Changing the account** after approval puts deposits back to pay-at-the-shop until Tikka admin
   looks again (a new `business_payouts.changed_at` against the approval). This stops a stolen
   phone from redirecting deposits.
5. **Only behind a hold.** The number is shown after a customer picks a time and types their number
   (rate-limited), never on the public page.
6. **Reports.** "Not received" answers and customer reports per business show in /admin; a business
   that answers "Not received" often gets looked at.

Tikka is not a party to the payment: customer and business deal directly. Tikka never refunds
(as today).

---

## 6. What stays the same

- Deposit rules, the 30% suggestion, per-service rules, minimum ₦1,000, the business's maximum.
- No-show protection (full price online), Pay it all now, Finish paying, booking alerts, receipts,
  Money, Today's bills, loyalty stamps, next-visit and Bring a friend.
- Owner-added bookings and their deposits (already "cash / transfer / card").
- The booking pass, Move or cancel with 24 hours' notice, no refunds.

## 7. Cards (Paystack), optional

Transfer is the default for everyone; **Take cards too** is a
switch on Get paid for owners who want automatic confirmation (customers abroad, people without a
bank app). With it on, the sheet shows "Pay by card instead" and the old Paystack flow runs, with
today's 3% fee and the owner's fee choice. Off, Paystack is never called for payments.

## 8. Money, admin and numbers

- Money: transfers count on the day they were confirmed, method "transfer", Tikka fee ₦0.
- /admin → Customer payments: Paystack totals as now (the ₦8,000,000 Starter limit matters less);
  transfers shown as counts and amounts confirmed by owners, apart.
- Analytics: `transfer_shown`, `transfer_sent`, `transfer_confirmed`, `transfer_not_received`,
  time to confirm (the number to watch).

### Numbers that counted Paystack deposits

Anything that means "this business takes deposits" now means **a deposit the owner confirmed**
(transfer or card), not only a Paystack one:
- Partners' first deposit shows as a step only: the ₦1,000 bonus was dropped on 14 Dec 2026 (`20261231430000_partner_no_bonus.sql`); partners earn only 30% of Tikka Plus.
- `deposit_received` analytics, "first deposit" on the partner page, /admin's active-business checks
  where they look at deposits.
- `deposit_live_at` / "You're approved. Deposits are on." fires when the ID is approved and a
  bank account with its full number is saved (no Paystack subaccount needed).

## 9. Words and legal

- Pricing, For businesses, FAQ, help, Get paid: "Customers pay you directly by bank transfer. It
  lands in your account straight away. Tikka takes 0%." The 3% line moves to cards only.
- Terms: payments by transfer go directly from customer to business; Tikka doesn't receive, hold or
  refund them; the business confirms receipt.
- Privacy: Tikka keeps the business's full account number to show customers who book.
- Both go to the lawyer before release (the "fee choice" terms text changes too).

## 10. Build order

1. Migration + database test (§4), on the test copy. Backfill script for account numbers (§4.1),
   run on live only after the founder sees the list.
2. Get paid: full number, Take cards too switch, the "pay you directly" words.
   Setup (§12): the 9 screens, "How customers pay you", the short ID card after Your page is live.
3. Booking sheet + pass + `/api/book-v2/sent`.
4. Owner: alert, Today's "Check these payments", Calendar, Money, reminders in the outbound cron,
   Didn't finish paying.
5. Payment links: page + owner side.
6. Admin, analytics, words, help. Legal text from the lawyer.
7. Check every screen at 375px; one live test with a real ₦1,000 transfer on a test business.

One migration, one db push, one commit, as usual.

---

## 11. Decisions (founder, 14 Dec 2026)

- **D1. Cards:** transfer by default for everyone; **Take cards too** is an opt-in switch on Get paid
  (Paystack, 3% fee on card payments only, the owner's fee choice).
- **D2. Hold times:** 30 minutes to send; after "I've sent it" the time stays held until the owner
  answers (up to 7 days); 2 hours after "Not received", then it's freed.
- **D3. Changing the bank account** after approval pauses deposits (customers pay at the shop) until
  Tikka admin checks the new account.
- **D4. Transfer receipts:** no screenshot upload in the first version (owners check their bank, not
  a screenshot; customers can send one on WhatsApp). Revisit if owners ask.
- **D5. Existing accounts:** a one-off script fills in full numbers from each Paystack subaccount;
  the founder sees the list before it runs on live.

---

## 12. Setup in 9 screens (decided 14 Dec 2026)

Transfers need only the bank and the account number (the bank returns the name), not a Paystack
subaccount, so money moves into setup and two pairs of screens merge. Real accounts today see 11
screens, then have to find Get paid for the ID and the bank, then wait. New:

| # | Screen | Was |
|---|---|---|
| 1 | **Your trade** | trade |
| 2 | **Name and WhatsApp** | name |
| 3 | **Logo and colour** | look |
| 4 | **Where you work**: state, city, area; at your place, theirs or both; travel fee | where + work |
| 5 | **Your services** (filled in for the trade and city) | services |
| 6 | **Photos** | photos |
| 7 | **Hours and how many at once** | hours |
| 8 | **How customers pay you** | deposit + rules, and the bank from Get paid |
| 9 | **Your page is live**, with the ID card | live + done |

### Screen 8: How customers pay you

One screen, top to bottom:

1. "Customers pay you directly by bank transfer. It lands in your account straight away. Tikka takes 0%."
2. **Your bank** (Paystack's list, searchable) and **Account number** (10 digits). As soon as the
   10th digit is in, the bank's name for it shows: "**MARIL KAY BEAUTY** · Is this your account?"
   with Yes / No, that's not it. (`resolveAccount()`, as Get paid today; no subaccount.)
3. **Deposit to book**: nothing picked; 30% marked "most pick this"; a fixed ₦ amount; or "No
   deposit for now". (Today's deposit step, unchanged.)
4. **Your booking rules**, already written for the trade, collapsed: "5 rules · Change". (Today's
   rules step, folded in.)
5. **Continue**. Under it: "Skip for now: customers pay at the shop. Add your bank any time in Get
   paid." Nobody is stopped from going live by the money step.

Saved through `save_payout()` (full number) and `save_deposit_settings()`, as Get paid and setup
already do.

### Screen 9: Your page is live

Today's celebration and Tell your customers, plus one card while the ID isn't approved:

> **One last thing: your ID (2 minutes)**
> Customers will see "ID checked by Tikka" next to your account, so they're happy to send a deposit.
> Deposits start the moment we approve it.
> [Send my ID]

**Send my ID** opens a short form in setup: ID type, name as on it, one photo (the private `kyc`
bucket, as today) and **Send**. Whether the business is registered (BN/RC and the CAC certificate)
moves to Get paid as "Add later (optional)"; not registered never blocked payments anyway.
`submit_kyc()` takes the shorter form; admin review is unchanged. Today keeps the "Send your ID"
nudge until it's sent, and "We're checking your ID" until it's approved.

### Why the ID stays

The commonest fear of a customer paying a business they found online is the vendor who takes the
deposit and disappears. "ID checked by Tikka" next to a bank-confirmed account name is the answer,
and it's what Tikka offers that a bare account number on Instagram doesn't. So no account number is
ever shown before the ID is approved (§5); the change is that the ID takes 2 minutes inside setup
instead of a separate trip to Get paid.

### In code

- `components/start/StartFlow.tsx`: `REAL_STEPS` becomes trade, name, look, where, services, photos,
  hours, pay, live (the table's order); `where` and `work` render as one screen; `deposit` and `rules`
  become `pay`; `live` and `done` become one. The demo (`STEPS`) follows the same order with its
  pretend ID and bank.
- `analytics`: `setup_step` names change; `bank_added` and `deposits_on` fire from screen 8,
  `id_sent` from the ID card.
- Existing businesses aren't sent back through setup: Get paid gains the same "How customers pay
  you" form, and Today shows "Add your bank so customers can pay you directly" to approved owners
  without a full account number (after the backfill, §4.1, that's very few).
- Check every screen at 375px, and time a full setup on a phone: the aim is under 6 minutes to
  "Your page is live".

