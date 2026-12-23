# Quotes paid in instalments: the plan

Phase 3 of Tikka Plus (docs/PLUS_PHASES.md). Agreed and built 23 Dec 2026 (`supabase/migrations/20261231770000_quote_parts.sql`, test 173, rules in `lib/quote-parts.ts`). Moved ahead of the vendor circle, which waits for what bridal artists say (docs/VENDOR_CIRCLE.md). Nothing here depends on their answer.

## The problem

A quote takes one deposit, and a booking can hold only one payment before the visit (`bookings.deposit_paid_kobo`). A bride paying ₦500,000 for a wedding usually pays in parts, so today the second and third payments have nowhere to go until the day itself.

## Example

Tola's wedding is on 14 March. The quote is ₦500,000.

| Payment | Amount | When |
|---|---|---|
| Holds the date | ₦200,000 | Now |
| Second payment | ₦150,000 | 31 January |
| Last payment | ₦150,000 | 7 March, a week before |

## How it works

1. **The owner, on the quote form.** Under the deposit: "How will they pay the rest?" **On the day** (as now) or **In parts before the day**. In parts suggests the dates and amounts; the owner can change them, up to 4 payments after the deposit, and they must add up to the total.
2. **The bride, on her quote and booking pass.** She sees every payment, its date, and what's paid. She pays the next one the same way as the deposit, and can pay early.
3. **The owner confirms** transfers on Check payments, as now, or records one paid by cash or transfer.
4. **Calendar, Today and Money** show the true total, paid and left. Each payment counts on the day it came in, and has its own receipt.
5. **Reminders.** Things to do says "Tola's ₦150,000 is due on Saturday" 3 days before, on the day, and when it's late, with the message written, sent from the owner's own WhatsApp.
6. **A late payment never cancels a booking.** The owner decides. Tikka never refunds.

## Free or Tikka Plus: decided 23 Dec 2026

Paying in parts is free; the reminders are Tikka Plus. The two earlier decisions disagreed. 18 Dec (docs/PLAN_2027.md): the instalment plan free, the reminders in Tikka Plus. 22 Dec (docs/PLUS_PHASES.md): "pay in parts" in Tikka Plus.

The founder chose 18 Dec's split. Recording money properly is part of getting paid, which is Free; Spark chasing it is Tikka Plus. If Tikka Plus ends, plans already agreed keep working.

## Build order

1. Database: `booking_payments` (the parts, their dates, what was paid, how and when) with its tests. The first payment stays the deposit; bookings without a plan don't change. Every place that adds up money reads both: bills, Money, receipts, customers, the day log, the monthly report.
2. The quote form and the bride's quote and pass; paying the next part; Check payments.
3. Reminders in Things to do and the morning brief.

Not in this step: instalments on ordinary bookings, automatic card charges, late fees.
