# Tikka Plus: what's free, what's Plus, and the build phases

Decided by the founder on 22 Dec 2026. **Free gets a business booked and paid; Tikka Plus is Spark doing the work, and everything that costs Tikka money per business.** Changes take effect at once (no notice period: one business is on Plus; for the rest it's the reason to join). Tikka Plus is ₦25,000 a month or ₦65,000 for 3 months (docs/PLAN_2027.md).

## Free

The business page and every page style, services, bookings and Calendar, deposits by transfer at 0%, Check payments, payment links and receipts, Today (Your day, Take payment), Customers, reviews, quotes and Get a quote, no-show protection, business cards and posters, alerts for new bookings and tomorrow's appointments, Spark's list on Today with the **top 3 jobs**, Money's basics (today's money, who owes, spending), the owner and **1 staff member**, this week's page visits, **Your year on Tikka**.

## Tikka Plus

1. **Spark, your assistant**: Spark's full list with Send all, Follow up in full, fill my empty slots, saved answers for DMs; later reminders by SMS, Reply for me and Spark on the page (AI).
2. **Get seen**: status calendar, ready posts and before-and-after pictures, your own web address with no "Made with Tikka" (3-month plan), 60 new photos and videos a month, vendor circle.
3. **Bring them back**: loyalty card, Bring them back, drops as many as you like (one live at a time, one scheduled), prepaid packages, aftercare and rebook.
4. **Money**: Money as a business manager (profit line, comparisons, report, evening alerts), the full business report, pay in parts, transfers confirmed for you (Mono), business statement, best days.
5. **Your team**: unlimited staff, staff calendars, team pay.

**The Tikka Plus guarantee**: if Tikka Plus doesn't bring in or save ₦25,000 in the first month, the next month is free.

Off the list: "Featured in search" (search is frozen), "No Made with Tikka" on its own (it comes with the web address), the ₦5,000 extra drop and the drop guarantee.

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | The Free and Plus line; unlimited drops; the guarantee; the pitch; terms; icon shortcuts; Your year on Tikka | **Built 22 Dec 2026**, not pushed |
| 2 | Spark without AI (brief, full list, empty slots, saved answers, the month's money); status calendar; ready posts and before-and-after; aftercare and rebook; the full business report (Plus) | Next |
| 3 | Vendor circle (invites to vendors not on Tikka); prepaid packages; quotes with instalments | |
| 4 | Business statement; best days and insights | |
| 5 | The team: unlimited staff, staff calendars, team pay | |
| Waiting | Reminders by SMS (sender name, CAC); transfers confirmed (Mono, Moniepoint?); Spark with AI; web address set up automatically; peak prices, waitlist filled by itself, supplies reminder, Google Maps listing | |

## Phase 1 checklist

- [x] Plan saved (this file)
- [x] Unlimited drops with Plus (`supabase/migrations/20261231680000_unlimited_drops.sql`: `quote()` answers `plus_included`, `publish_drop()` makes the Plus voucher itself; the drop guarantee stops; builder says "Included with Tikka Plus" and "Publish")
- [x] Spark's list top 3 on Free (`ThingsToDo plus`); Follow up (`PlusGate`), Money's business manager (`MoneyView plus`, the report route, `money_alert_data()` only for Plus), more than 1 staff (`invite_staff()` answers `needs_plus`) and page-visit sources (`PageVisits plus`) in Plus; `plusUnlocked()` in `lib/plus.ts` (demo shows everything)
- [x] The Tikka Plus guarantee (`PLUS_GUARANTEE`, honoured by hand with a gifted month); `PLUS_FEATURES`, the Plus page, For businesses pricing and FAQ, help and reminders say the new list
- [x] Terms: wording for the lawyer in docs/LEGAL_DRAFT_PLUS_2027.md (live terms unchanged until cleared)
- [x] Shortcuts on the Tikka icon (`app/manifest.ts`: Today, Add a booking, They're here now, Check a code)
- [x] Your year on Tikka (`/app/year`, `lib/year.ts`; Today's card 15 Dec – 31 Jan; menus)
- [x] Tests (DB 009, 014, 038, 068, 109 updated; 017 fails on the test copy before and after, unrelated), typecheck, lint; checked at 375px with the demo

Still open: "No Made with Tikka" is still on for every Plus month in code (`hasPlus()`), not only the 3-month plan: switching it would take it off Maril kay's monthly page, so it waits for the founder. Database push by the founder: `supabase db push --linked`.
