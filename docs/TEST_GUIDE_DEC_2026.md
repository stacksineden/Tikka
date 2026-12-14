# How to test what we built (13 to 14 Dec 2026)

This covers the second-visit features (phases 1 to 4), the rewritten follow-up messages, direct transfers and CAC papers later. Tick each box as you go. Anything that looks wrong, write down the screen and what you tapped.

## Before you start

1. Open http://localhost:3000/sign-in in your browser. The local server is already running. If the page doesn't load, run `pnpm dev` in the terminal and wait for "Ready".
2. **Use the demo only.** On your laptop, the app talks to the live database. The demo keeps everything in memory, so it can't touch real customers. Don't sign in with a real account here.
3. **The demo's "today" is frozen at 20 October 2026.** When a step asks for a date, count back from 20 Oct, not from today.
4. **WhatsApp buttons open real WhatsApp.** The demo numbers below might belong to real people. Look at the message, then close WhatsApp. Never press send.
5. The demo forgets everything when the server restarts. If that happens, start again from Step A.

## A. Make a demo business (5 minutes)

- [ ] On sign-in, tap **Start a new business (demo)**.
- [ ] Go through setup: pick **Makeup**, type a name and a WhatsApp number, **Not yet** for the logo, type an area (e.g. Bodija), **Customers come to me**, keep the services, **Skip for now (demo)** on photos, keep the hours, then **Put my page live**.
- [ ] You'll land on "Your page is live!". Skip the ID screen: go to http://localhost:3000/app.
- [ ] On Today, tap **Add a sample day (demo)**. You now have bookings, customers and money to play with.

**Check:** the menu shows Today, Calendar, Customers, Follow up, Money, Loyalty card, Bring a friend.

## B. Follow up (who to message today)

Follow up starts empty. Add two customers so it has someone to show:

- [ ] Customers → **Add a customer** → "Kemi Ola", 0803 555 0101 → **Add customer**.
- [ ] On Kemi's page, **Add a past visit** → date **20 Sep 2026**, Full glam, ₦25,000 → **Add visit**.
- [ ] Add another customer, "Bayo Ade", 0803 555 0102, with a past visit on **1 Aug 2026** (more than 60 days before 20 Oct).
- [ ] Open **Follow up**.

**Check:**
- [ ] Kemi is under **Due back** ("Full glam · 4 weeks ago").
- [ ] Bayo is under **Haven't been back**, and his message includes the comeback offer ("a free ₦3,000 add-on…").
- [ ] **See or change the message**: does it sound like you talking to a customer? First name, one easy question ("Shall I book you in?"), the link last. No "reward", "claim" or "We miss you!".
- [ ] Change a word in the message, then tap **Use ours again**: it goes back.
- [ ] **Done** takes the row away, and **Undo** brings it back.
- [ ] **Send** opens WhatsApp with the message. Look, then close it without sending.
- [ ] Under Bayo's group, change **Your offer for customers who haven't been back in 2 months** (e.g. "free lashes"), **Save**: Bayo's message now uses your words.
- [ ] Tap **Done** on Bayo: once nobody is under Haven't been back, the offer box goes too. It only shows next to the people it's for.
- [ ] Open **When are customers due back?** and set Full glam to 60 days: Kemi leaves Due back.

## C. Loyalty card

- [ ] Open **Loyalty card**. Pick **6** visits.
- [ ] Set the halfway reward to **Money off ₦30,000**, more than the full-card reward. **Check:** a warning says the halfway reward is worth as much as the full card or more. It warns, it doesn't block.
- [ ] Set it back to something small, pick a full-card reward, **Turn on loyalty card**.
- [ ] Open Kemi's page. **Check:** her card shows her stamps (her paid past visit counts).
- [ ] **Send card**: read the WhatsApp message ("You've been so good to us…", "2 stamps out of 6"…). Close without sending.
- [ ] Back on the loyalty page: **Send everyone their card** lists who hasn't had theirs.

## D. Bring a friend

- [ ] Open **Bring a friend**. Read what the friend gets and what your customer gets. **Turn on Bring a friend**.
- [ ] On a customer who has come in, tap **Send their link** and copy the link from the message.
- [ ] Open that link in a private browser window. **Check:** the business page says "{name} sent you" with the friend's reward, and the booking sheet shows it before paying.

## E. After a visit: book the next one

- [ ] On **Today**, on a sample customer who is here, tap **Take ₦X** (or **Finish** if paid in full) and record cash.
- [ ] **Check:** the confirmation offers **Book {name}'s next visit**, opening Calendar on a suggested day. If loyalty is on, it also says where their card is ("Loyalty card: 2 stamps out of 6…").
- [ ] If Bring a friend is on and a customer has a reward waiting, Take payment offers **Use their…**.

The counter version (Check a code → confirm a Tikka → **Book their next visit**) only works for real businesses. Test it on the live site with a real Tikka from your own drop.

## F. Drops: one reward or mixed

- [ ] **Drops → Create a drop**, pick a goal, then the offer step asks **How do you want to give rewards?**
- [ ] **Mixed rewards** gives three cards (Legendary, Rare, Thank-you). **One reward** skips straight to one card everyone gets.
- [ ] You don't need to publish. Back out when you've seen it.

**Came back again** on drop results needs real drop history. Check it on a real finished drop on the live site.

## Payments: who switches what

There are two switches, and you'll only see the second once the first is on.

**1. Tikka's switch: you, for every business at once.** /admin → **Money** → **Direct transfers**.
- **Off (now):** every business is paid the old way, through Paystack, next working day, with the fee. The owner sees no choice, which is why you couldn't find one.
- **On:** businesses whose bank account Tikka has checked are paid by bank transfer, straight into their account, 0% fees. A business whose account isn't checked yet can't take deposits until you check it in /admin → To review → **Bank accounts to check**; its customers book and pay at the shop meanwhile.

**2. The owner's choice: each business, once the switch is on.** Get paid → **How customers pay you**:
- **Bank transfer only:** 0% fees. This is where every business starts.
- **Bank transfer and cards:** customers can also pay by card through Paystack, with the 3% fee (the owner picks who pays it).

**Businesses already running when you switch on.** If the backfill filled their number, they're on transfer and cards and have nothing to do. If not, Today shows them **Customers can now pay you directly** with **Add my account number** (Get paid); until they add it, payments keep working through Paystack. They can hide the card with X. See it now on http://localhost:3000/dev/transfers.

The owner can't go back to Paystack only: with the switch on, transfers are always there and cards are the extra (decided 14 Dec 2026). The choice shows only when the switch is on, the business has a bank account, its ID is approved and Paystack is set up. To see it now, open http://localhost:3000/dev/transfers and scroll to "Get paid: how customers pay you".

## G. Direct transfers (preview only for now)

The switch is off until the lawyer clears the text, so nothing about transfers shows on the real pages yet, including the 0% on the landing page. To see every screen now, with sample data:

- [ ] Open http://localhost:3000/dev/transfers (development only). Shrink the browser to phone width.
- [ ] **Check, as a customer:** the pass with the bank, account number, exact amount and reference, each with Copy; "I've sent it"; the waiting state; "hasn't seen your transfer yet"; the payment-link version.
- [ ] **Check, as the owner:** the "Check payments" card; "Check your bank app balance, not an SMS or a screenshot"; **Got it**, **Not received**, **A different amount came in**.
- [ ] **Check, in Get paid:** "How customers pay you" (transfer only, or transfer and cards); the folded **Registered with CAC?** card.
- [ ] **Check, the public wording once it's on:** the Home card ("0% fees: every naira is yours"), the deposit picture and the FAQ at the bottom. On the landing page the hero chip becomes "0% fees on bank transfers" and the pricing banner "0% on bank transfers. Every naira is yours."

**The live test, after the lawyer clears the text:**

1. In /admin → To review, check each business in **Bank accounts to check**.
2. /admin → Money → turn **Direct transfers** on.
3. On your own business: book a service with a ₦1,000 deposit from your phone, as a customer.
4. Send ₦1,000 from your own bank app to the account shown. Tap **I've sent it**.
5. The owner phone gets "₦1,000 from …?". Open **Check payments**, check the bank app, tap **Got it**.
6. The pass now says booked, Calendar shows "Deposit paid", Money shows ₦1,000 in.
7. Repeat with a payment link from Money.
8. Try **Not received** once: the customer's pass says so and keeps the time 2 more hours.

## H. CAC papers later

Only works with a real account, so test it on the live site with your own business:

- [ ] Get paid → **Registered with CAC?** → BN or RC, the number, a photo → **Save**. **Check:** "Saved. Your CAC papers are with us."
- [ ] /admin → To review → **CAC papers added**: the business, number and certificate are there. **Looked at** removes it.

## What I couldn't check for you

- **What I walked through myself:** setup (A), the sample day, Follow up with an added customer (B), and that the Loyalty card and Bring a friend pages open on the demo (C, D).
- **What comes from the build notes:** the rest of C and D, and all of E and F. If a step doesn't match the screen, that's worth telling me.
- **Real accounts and live switches:** Add to calendar (it shows only while claims are on the page and a drop is scheduled), the counter's "Book their next visit", Came back again, direct transfers and CAC papers.
