# Prepaid packages: the plan

Tikka Plus, phase 3 (docs/PLUS_PHASES.md). Written 23 Dec 2026. **Part 1 approved and built 23 Dec 2026** (`supabase/migrations/20261231780000_packages.sql`, test 174). Booking online with one built the same day (`20261231790000_package_booking.sql`, test 175). Buying on the business page, the reminders and the Plus total built 23 Dec 2026 (`20261231800000_buy_package.sql`, test 176). The package flow is complete.

## The idea

A customer pays once for several visits, usually for a little less than paying each time. The owner gets the money now, and the customer has a reason to come back to them and not someone else.

## Example

Divora sells gel nails at ₦15,000. She makes a package: **5 gel nails for ₦65,000**, use within 6 months. Bisi pays ₦65,000 today. Each time she comes, Divora taps Use a visit, and Bisi's link shows "3 of 5 left".

Best for things people repeat: nails, lash refills, brows, barbing, braids touch-ups, facials, massage, studio hours. Not weddings (use a quote with instalments).

## How it works

1. **The owner makes one.** Pick a service (and its option), how many visits (2 to 10), the price, and how long it lasts (1, 3, 6 or 12 months). Tikka shows the normal total and what the customer saves.
2. **The customer buys it.** From the business page, or a link the owner sends on WhatsApp. They pay the full price the usual way: a transfer the owner confirms, or a card if she takes cards. The owner can also record cash.
3. **They get a package link** with what's left, the last day to use it, and Book a visit.
4. **They book, and pay no deposit** while the package covers the visit. Extras are paid on the day.
5. **At the visit**, Today shows "Paid with a package · 3 of 5 left". One tap marks it used.
6. **Things to do**: "Bisi has 2 visits left and 3 weeks to use them", with the message written.

## The rules

- **Money counts the ₦65,000 once, on the day it's paid.** Each visit then counts as a visit, with nothing more to collect. Money also shows "You owe customers 7 visits, worth ₦91,000", because it's money already paid for work not yet done.
- **A visit is used only when they come in.** Cancelling a booking in time gives the visit back. For a missed visit, the owner decides whether it counts.
- **When time runs out** the visits stop working. The owner can give more time. The customer sees the last day before paying and on the link.
- **Changing the package's price** never changes ones already sold.
- **The package belongs to the WhatsApp number.** No sharing in the first version.
- **Tikka never holds or refunds the money**; the business does, and the page says so before they pay. The lawyer should see this wording and the expiry rule.
- **Loyalty card:** a package visit earns a stamp like any paid visit.

## Free or Tikka Plus

Selling packages is Tikka Plus. If it ends, no new ones can be sold, but packages already sold keep working, because customers have paid.

It also gives Tikka Plus a number in naira: "Packages brought in ₦195,000 this month", listed with each sale.

## Risk to watch

A customer who has paid for 5 visits trusts the business to be there. Only businesses with an approved ID can sell packages, and a package can't be above the business's maximum per payment.

## Build order

1. (Built.) The package, selling it (link and recorded by hand), the customer's link, and Use a visit on Today. Money counted correctly, with tests.
2. (Built.) Booking online with one: no deposit while a visit covers it, extras paid on the day. Buying a package on the business page.
3. (Built.) Reminders in Things to do, and packages in What Tikka Plus brought you.
