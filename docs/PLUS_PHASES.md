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
| 1 | The Free and Plus line; unlimited drops; the guarantee; the pitch; terms; icon shortcuts; Your year on Tikka | **Live 22 Dec 2026** (main 211184a) |
| 2 | Spark without AI (brief, full list, empty slots, saved answers, the month's money); status calendar; ready posts and before-and-after; aftercare and rebook; the full business report (Plus) | **Next** |
| 3 | Vendor circle (invites to vendors not on Tikka; plan in docs/VENDOR_CIRCLE.md, waiting for approval); quotes with instalments (built 23 Dec 2026, docs/INSTALMENTS.md: paying in parts free, reminders Tikka Plus; the circle waits for what bridal artists tell the founder); prepaid packages (docs/PACKAGES.md: built 23 Dec 2026: make, sell, buy on the business page, use a visit, book online with one, reminders, counted in What Tikka Plus brought in) | |
| 4 | Business statement (built 23 Dec 2026: `/app/statement`, `lib/statement.ts`, PDF; stopped regular costs keep their past, `20261231810000_stopped_costs.sql`, test 177); best days (built 23 Dec 2026: `/app/best-days`, `lib/best-days.ts`, no database change) | |
| 5 | The team: unlimited staff, staff calendars, team pay | Unlimited staff and **staff calendars built 23 Dec 2026** (docs/STAFF_CALENDARS.md, `20261231820000_staff_calendars.sql`, test 178), with invites by name, alerts and days off (`20261231840000_staff_own_day.sql`, test 180); **team pay built 23 Dec 2026** (docs/TEAM_PAY.md, `20261231830000_team_pay.sql`, test 179). Phase 5 done |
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

Terms: the lawyer reviews after (his way: implement, then send the list of changes). The terms were updated on 22 Dec 2026 and docs/LEGAL_DRAFT_PLUS_2027.md is the list to send him.

Still open: "No Made with Tikka" is still on for every Plus month in code (`hasPlus()`), not only the 3-month plan: switching it would take it off Maril kay's monthly page, so it waits for the founder. Database push by the founder: `supabase db push --linked`.

## Phase 2 plan, in order

Each step goes live on its own once checked. Spark's preview already does most of step 1 without AI (`lib/spark.ts`, development only).

1. **Spark, for real, without AI** (Tikka Plus). *Built 22 Dec 2026 on `plus/phase-2`, not live yet:* `SPARK_ON` (on unless `NEXT_PUBLIC_SPARK=off`), Approve saves through `sparkApproveAction()` (re-checks the booking or bill on the server), Free owners get `sparkLocked()` (counts only, never names or numbers), Saved answers (`savedAnswers()`, the owner's own in `spark_replies`, migration `20261231690000_spark_replies.sql`, test 165). Reply for me stays next to them. The example people and "This month with Spark" stay development only. Each business can name its assistant (`businesses.assistant_name`, migration `20261231700000_assistant_name.sql`, test 166); the name shows everywhere the owner meets it, and later on the customer side. The preview becomes the real thing for owners with Tikka Plus in production. Free owners see what Spark would do and a Tikka Plus button.
   - It opens with the brief, then the chips: What's my day like, Who owes me, Remind tomorrow's customers, Fill my empty slots, the month's money.
   - "Bisi paid 5k cash", "Move Tola to 3pm" and "Block Friday afternoon" really happen after **Approve**, through the same server actions as Today and Calendar.
   - **Saved answers** replace "Reply for me": ready replies for the questions customers ask most (price, how long, free times, deposit, where you are), filled in with their real prices and free times, plus the owner's own saved replies. Copy and paste into WhatsApp. Rules, no AI.
   - The made-up example people and the "Example" numbers go.
2. **Aftercare and rebook** (Tikka Plus). *Live 22 Dec 2026:* Follow up's "aftercare" row (so Things to do too) 1 or 2 days after a booking or sale, with that service's tips (`lib/aftercare.ts`, ready-made by service words, the owner's own per service in `service_aftercare` by name, migration `20261231710000_aftercare.sql`, test 167), when they're due back and the link. After a visit, the next morning: aftercare tips for that service in the owner's words (ready-made per trade, changeable), with when to come back and the booking link. It goes from the owner's WhatsApp through Things to do and Follow up, one tap each.
3. **Ready posts and before-and-after** (Tikka Plus). *Live 23 Dec 2026:* `/app/posts` (Get more customers), drawn by `/api/posts/image` (`lib/post-art.tsx`, one design per page style; rules in `lib/ready-posts.ts`); samples for every style at `/dev/ready-posts`, approved by the founder 23 Dec 2026. Pictures ready for WhatsApp status and Instagram, in the business's colours: a service with its price, "Free this week" times, a review, and a before-and-after from two of their photos. Tap to save or share. Builds on "Tell your customers" (`bookingImage()`). Before and after (23 Dec 2026): each side can be picked from the phone's gallery (owners rarely keep before photos on their page); those photos go to `/api/posts/image` as a POST, are drawn into the picture and thrown away, never stored.
4. **Status calendar** (Tikka Plus). One status idea a day for the week (Monday free times, Wednesday a review, Friday a before-and-after, weekend "book for next week"), each with its picture from step 3 and the words. In the morning brief and Things to do: "Today's status is ready". *Built 23 Dec 2026, not live yet:* `lib/status-calendar.ts` (pure; Monday free times, Tuesday a service, Wednesday a review, Thursday another service, Friday a before and after, Saturday free times, Sunday "next week is open"; services take turns week to week; words in the owner's voice, link last), `lib/status-calendar-data.ts`; Ready posts opens with Today's status (picture, words, Copy the words) and This week; Things to do has "Today's status is ready" (`job_marks` kind `status`, ref the day, `supabase/migrations/20261231730000_status_job.sql`, test 169), marked when it's shared or saved; with Plus the 7am brief says "Today's status is ready to post."
5. **The full business report** (Tikka Plus; Free sees one real line a month). *Live 23 Dec 2026:* `/app/report`, PDF, Things to do and one push on the 1st (`lib/month-report.ts`, migration `20261231760000_month_report.sql`, test 172). Month by month: money in and kept, bookings, new and returning customers, no-shows, best services, best days, and what Tikka Plus brought in. Something to send to an accountant or a bank.
