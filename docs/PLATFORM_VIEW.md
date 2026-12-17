# Tikka: the features we're going with

Agreed with the founder on 17 Dec 2026, after the Phase 2 plan of 16 Dec (docs/PHASE_2.md) and a day of research and discussion. **This replaces the feature lists and plans in docs/PHASE_2.md §3, §4 and §9 where they disagree.** Not yet built; the build plan and its phases are at the end.

**Who it's for:** solo beauty professionals in Nigeria who get their customers from Instagram and WhatsApp. Photographers keep everything they have now; nothing new is built just for them until beauty is working.

**The story:** get booked, get paid, they show up, they come back, and Spark does the work for you.

---

## 1. Get booked

- **The booking page**: their website for the bio, in their own style, with their work, prices and reviews.
- **Services with exact prices**: options, extras, home service with a travel fee.
- **Online booking with only free times.**
- **Adding bookings by hand**: another time, or "They're here now" for walk-ins.

## 2. Get paid

- **Deposits straight to the owner's bank, 0%.** The owner confirms in Check payments.
- **Part-paid handling**: ask for the rest, or book them anyway.
- **Payment links** for balances.
- **Today and Money**: who's coming, who paid, who owes, what came in.
- **Receipts** for every payment.
- *Low tone:* **Products on the page** (see §7).

## 3. They show up

- **Deposits and no-show protection**: pay in full after 2 missed bookings.
- **The booking pass**: move with 24 hours' notice, or cancel.
- **Reminders to customers** (new): Spark lines them up and the owner sends each with one tap. Automatic once WhatsApp's API is in (after the CAC).

## 4. They come back

- **The client book**: one customer per WhatsApp number, with visits, spend and what they owe.
- **Follow up**: everyone worth a message today, already written, one tap each.
- **The loyalty card**: visits, not points, stamped automatically on every paid visit.
- **Reviews** from people who came in.
- *Low tone:* **Drops** (see §6).

## 5. Spark: it's done for you

### The front desk (the assistant on the page; the owner names it, for example "Alero")
- The owner's WhatsApp Business **greeting and away messages** send customers the chat link automatically (no API needed), and the owner can send it any time with a quick reply.
- It answers prices and free times from the real data, books, and gives the transfer details for the deposit, even at night.
- **It asks the owner when it should** (a push to their phone): questions it can't answer, discounts, "Ada says she's sent ₦12,500, check your bank app."
- **Remember this**: it saves the owner's answers so it doesn't ask twice.
- It remembers returning customers by their number. It shows booking details only through the customer's own pass link, never to a typed number.

### The back office
- **The morning brief and the evening check**, replacing today's separate alerts (1pm, 6pm, 8pm, Sunday, Monday).
- **Chasing money**: who owes, the messages written with payment links, one tap each to send from the owner's own WhatsApp.
- **Filling empty days**: finds the gaps, who's due back, writes the messages and a status picture.
- **Reply for me**: the owner shares a customer's message and Spark writes the answer with real prices and free times.
- **Do it by asking**: "Move Tola to 3pm", "Ada paid ₦10,000 cash". A card the owner approves.
- **Ask anything**: who owes, this month's money, who hasn't come back.
- **What it did this month, in naira**: bookings the assistant took, money chased, empty days filled, customers brought back.

### Spark's rules
- It never confirms money, never says a price or time it doesn't have, and never gives a discount the owner didn't set.
- Nothing goes to a customer's WhatsApp without the owner's tap.
- It says it's the business's assistant (the lawyer checks the wording).
- Staff never get Spark.

### Why Spark, and why without WhatsApp's API
- **Meta's Business Agent** has been global since 3 June 2026 and is promoted to Nigerian businesses; it answers chats inside WhatsApp. Spark doesn't compete there. **Meta's agent answers your chats; Spark runs your business behind them**, from the calendar, prices, deposits and who owes.
- **Vyné** (not live yet) is building an owner-side assistant too (Vee: drafts replies, spots empty slots). Tikka's difference is the front desk on the page and deeper money handling.
- **The CAC makes Spark automatic; it doesn't make Spark possible.** The page chat, greeting links, one-tap sending and pushes to the owner need no CAC or Meta approval.

## 6. Drops (low tone)

**What it is:** a limited offer behind one link, for new customers and those who haven't been in a while. Every visit stamps their loyalty card.

- **One reward for everyone.** No more three tiers (the law on prizes decided by chance, nobody feeling they got the small one, easier to set up and explain). Old tiered drops keep working until they end.
- **Always limited:** how many cards and an end date (Tikka suggests a number from what the owner can serve, and 7 or 14 days).
- **Who can claim:** everyone; **everyone except regulars** (no one who came in during the last 60 days; the default); or only people who've never been.
- **The reward** comes from ready-made offers for the trade (free extras first) or the owner's own words, with a condition. It must be an amount or a service Tikka can read, so it comes off the booking. A gentle line warns against big discounts, never a block. The owner can name the card ("Founding client").
- **The customer:** opens the link, sees the sealed card, enters their number, holds to open, the card flips ("You got a reward! … · No. 12 of 30 · Use by …"), then **Book your time** with the reward on the bill.
- **The visit** stamps the loyalty card. Give more time stays.
- **Sharing:** the link, the permanent QR poster, and Follow up's "Haven't been back" message carries the drop link while a drop is live.
- **Results:** claimed, booked, came in, spent, came back. The guarantee stays (fewer than 5 customers, the next drop is free).
- **Goes:** three tiers, the reward mix, "a good card early", the bring-back and quiet-days goals, promoting the marketplace.

## 7. Products on the page (low tone)

Two owners asked for a shop. The answer is a small Products section, not a store.

- The owner adds products: photo, name, price, a short description.
- The customer either **adds it to their booking** (one bill, paid and collected at the appointment) or **buys now** by transfer to the owner's bank (the owner confirms in Check payments) and collects at the shop or arranges it on WhatsApp.
- It shows on Today, Money and the customer's page, with a receipt.
- **Not included:** delivery, a cart with many items, discount codes, a separate store. The owner can mark a product **Sold out**; stock counts come later only if it gets used.
- Before building: ask the two owners what they sell, how many a week, and whether the buyers are the same people who book.

---

## The plans

| Plan | Price | What it means |
|---|---|---|
| **Free** | ₦0 | You run it yourself: jobs 1–4 by hand |
| **Spark** | ₦25,000 a month, ₦65,000 a quarter | It's done for you: Spark, the loyalty card, drops, no "Made with Tikka", more photos |

- **One paid plan.** The ₦10,000 Tikka Plus goes: next to Spark it would pull owners to the cheaper plan, and they'd blame Tikka for what it lacks. Current Plus owners keep their price until they renew. Where Products sits (Free or Spark) is decided with the pricing.
- Founding owners get ₦65,000 a quarter, locked, and a say in what Spark learns next.
- When WhatsApp's API comes in, Spark gets it at no extra cost.
- Anyone who stops paying goes back to Free with everything kept. Free never gets worse; no limits on bookings.

### Why ₦25,000 holds (research, 17 Dec 2026)

| Help an owner could hire | Typical monthly pay in Nigeria |
|---|---|
| Receptionist / front desk | Median about ₦47,000; job ads mostly ₦60,000–₦70,000 |
| Customer service | About ₦90,000 |
| Entry-level social media / DM assistant | ₦60,000–₦120,000 |
| Admin assistant | About ₦100,000 |
| National minimum wage | ₦70,000 |

A small beauty business realistically pays ₦40,000–₦70,000 for one person on DMs and bookings. Spark is about half the cheapest of those and works at night and on Sundays. For owners who hire nobody, **one extra booking a week pays for it**.

The pitch: *"A front desk person costs ₦50,000–₦70,000 a month. Spark costs ₦25,000, answers your customers at night, chases what you're owed and fills your empty days."*

The real risk isn't the price; it's whether customers click through to the assistant. That's tested first (below).

---

## Quietly there (live today, never pitched)

These already exist for real businesses. They answer the questions owners ask once they use Tikka.

| Feature | Where the owner finds it |
|---|---|
| Waitlist | Full days; Calendar shows them with "Tell {name}" and "A place is free now" |
| Event days | A service set as an event: the whole date blocked, with a call time |
| Gap time | Booking settings → Time between bookings |
| Questions per service | Up to 3 per service, asked in the booking sheet |
| Customer stages | Customers: Owes you, Coming up, New, Came in, Regulars, Not back |
| Past visits | A customer's page → Add a past visit |
| Page styles | Your page → Page style (6 styles, preview first) |
| Business cards and QR posters | Cards & posters |
| Status images | Your page → Tell your customers |
| "ID checked by Tikka" seal | On the page once Tikka approves their ID |
| Staff on the counter | Team: staff check codes and mark Arrived, never see numbers or money |
| Give more time | A Tikka in Customers or at the counter (owner only) |

## Not now

- **Frozen** (keeps working for anyone using it; no new work, not promoted): the marketplace and search, Bring a friend and Who sent them? (to fold into the loyalty card later), Tikka Studio, three-tier drops.
- **Later:**
  - After the CAC: Spark inside WhatsApp, a unified WhatsApp and Instagram inbox, fully automatic reminders, SMS reminders with a sender name.
  - Quotes and instalments (when bridal is the next push), packages and gift cards, stock counts and delivery for products (if Products gets used), staff calendars, commission, tax invoices, client galleries for photographers, Spark's weekly advice, voice notes to Spark.
- **Not doing:** a full shop with delivery, Tikka holding customers' money or refunding, POS hardware, salons with many staff (2027).

---

## The build plan (agreed 17 Dec 2026)

The lawyer said to plan what to build and in what phases. **This is the last restructure.** Once it's done, Tikka goes to market as it is and sells it. New ideas, or a competitor's feature, go on the "Coming later" list owners can look forward to; they don't go into the build. Real bugs from owners are still fixed.

**The phases run in order. Each one starts only when the founder approves it**, after seeing the one before working. The Saturday 19 Dec start is dropped; Phase 1 starts on the founder's go-ahead.

**Selling doesn't wait for building.** The founding pre-sale starts in Phase 1, with the honest pitch: what Spark does now, and what arrives each week.

How every phase is built (CLAUDE.md): the migration and its database test before the UI, checked at 375px first, `pnpm test`, `pnpm test:db`, `pnpm lint` and `pnpm typecheck` passing, no gambling words, ₦ always.

### Phase 0: settle and test (now)
No building; it can carry on next to Phase 1.
- **Confirm** the one plan and its prices (₦25,000 a month, ₦65,000 a quarter, founding ₦65,000 locked).
- **The lawyer:**
  - Spark: chats handled by an AI provider abroad (NDPA), customers told it's the business's assistant, how long chats and saved answers are kept.
  - Flat drops: does a free-to-claim, one-reward offer need a promotion permit (NLRC, the FCCPC's 2026 draft)?
  - Products on the page: who's responsible for what's sold (the business, never Tikka).
  - The move from Tikka Plus to the one plan (terms, current subscribers).
- **The assistant test, with nothing built:** a few owners set their WhatsApp Business greeting and away messages to send their booking page with a tagged link (`?src=greeting`). Page visits already record the source, so after a week we know how many customers click through from WhatsApp.
- **Ask 10 owners:** do they pay anyone to reply to DMs or run things, and how much; what products they sell and how often.
- **Pull the numbers** in docs/PHASE_2.md §2.

### Phase 1: one plan, one story (about a week, on approval)
- **One plan in the database:** Spark replaces Tikka Plus for new buyers (month and quarter). Current Plus owners keep their price until they renew. The Christmas sale (Plus at ₦5,000, until 3 Jan) is honoured as sold. Partners' 30% and business invites move to the new plan.
- **The founding pre-sale page:** what Spark does, what arrives when, ₦65,000 a quarter locked, by the normal payment flow. Start with the 2 owners who said yes.
- **The words everywhere:** the hero and page title, pricing (Free and Spark), FAQ, help guides, Tikka Plus page becomes the Spark page. Booking page first, then deposits straight to the bank, then Spark.
- **Freeze, quietly:** take the marketplace and search, Bring a friend, Who sent them? and Tikka Studio out of the menus and pitches (they keep working for anyone using them). Hide three-tier drops from new drops.
- **Done when:** a new owner sees one story and one paid plan everywhere, and a founding owner can pay ₦65,000.

### Phase 2: Spark, the back office (after Phase 1, about 2 weeks)
The part owners use every day, built first because it works for every owner from day one.
- **Talk to Spark:** one chat in the dashboard, reachable in one tap from every screen.
- **First actions, each a card to approve:** payment links ready to send, move and check bookings, record a payment, block time, add a booking.
- **Ask anything:** "Who owes me?", "What's my day like?", "What did I make this month?"
- **Chasing money:** who owes, the messages written, one tap each from the owner's WhatsApp.
- **Reminders to customers:** tomorrow's appointments lined up, one tap each.
- **Reply for me:** the owner shares a customer's message (Android share, or paste), Spark writes the answer with real prices and free times.
- **The morning brief and the evening check:** replace the 1pm, 6pm, 8pm, Sunday and Monday alerts.
- **A monthly AI limit per business** and the cost recorded.
- **Done when:** founding owners use Spark daily for a week without a wrong price, time or amount.

### Phase 3: Spark, the front desk (after Phase 2, about 2 weeks)
- **The assistant on the page:** the owner names it; it answers prices and free times from the real data, books, gives the transfer details, and the time is held as now.
- **Set-up guide** for the WhatsApp Business greeting, away message and quick reply with the chat link.
- **Trust, so customers click** (the founder's idea, 17 Dec 2026). A link from a stranger looks like spam, so:
  - **The message with the link is written by Tikka** (the owner can change it): it names the assistant as working for the business, says it answers every question and books, and says plainly that **it never collects money or asks for card details, PINs or codes**; deposits only go to the business's own bank account, in the business's name.
  - The link itself shows the business's name (`usetikka.com/ada/chat`), and it arrives from the business's own WhatsApp: the strongest proof there is.
  - **"Check I really work for Ada"** in the chat: the assistant takes the customer's WhatsApp number and pushes the owner, whose WhatsApp opens to that customer with a message ready ("Hi, it's Ada. Alero is my assistant, you're in good hands."). One tap and the customer hears it from the owner's own number. The customer can keep chatting meanwhile; at night it says the owner will confirm when they're free.
  - In the chat: the "ID checked by Tikka" seal, the business's photos and reviews, and before any deposit, "You'll pay {business}'s own account: {account name}. The assistant never takes payment."
  - Measured in the assistant test: how many open the link, and how many ask for the check.
- **Asking the owner:** pushes for questions it can't answer, discounts and "she says she's sent it"; the owner answers in Spark and the customer gets it.
- **Remember this:** saved answers the owner can see, change and remove.
- **Returning customers** recognised by number; booking details only through the customer's own pass link.
- **Filling empty days:** gaps, who's due back, the messages and a status picture.
- **What Spark did this month, in naira**, on Today and the Spark page (it replaces "What Tikka Plus brought you").
- **Done when:** the assistant answers a test set of real customer questions with no wrong answer, and founding owners have it on their greeting message.

### Phase 4: drops, rebuilt with the new card (after Phase 3, about 2 weeks)
Aimed to be ready before Valentine's (14 Feb), the beauty season. The card redesign (docs/REWARD_CARD.md) and the flat drop are built together, because the card is the drop.
- **Database:**
  - One reward per new drop (the deck holds one reward; tiers stay readable for old drops).
  - The card's name (`tier_name`, up to 20 letters, never "Legendary" or "Rare"); default **"Welcome"** when the owner doesn't name it.
  - The reward as an amount or a service, so it comes off the booking.
  - **Who can claim:** everyone, everyone except regulars (no visit in the last 60 days; the default, checked against the client book by number), or only people who've never been. Checked in `claim_card()`, never in the browser (rule 1).
- **The builder, three screens:** the reward (ready-made offers for the trade, free extras first, or their own words, with a condition, the gentle warning on big discounts, and the card's name), how many and until when (a suggested number, 7 or 14 days, who can claim), check and publish.
- **The card ("The Print"):** the one-reward version only: the business's own background in the frame, its stamp, the name in Fraunces, the card's name in gold, **"No. 12 of 30"**, the QR and the written code on the back, "Made with Tikka". The three tier finishes and the Legendary confetti go. The hold to open stays exactly as it is. Opening: today's tear-open restyled in The Print's paper (the sleeve is not built).
- **After the flip, Book your time:** the booking sheet with the reward already on the bill and the deposit as usual.
- **The visit** stamps the loyalty card. **Follow up's "Haven't been back"** carries the drop link while a drop is live.
- **Results:** claimed, booked, came in, spent, came back. The guarantee stays.
- **The card image** for WhatsApp and sharing: the same look, never the code or the QR.
- **Done when:** a drop goes from the builder to a booked, paid, stamped visit at 375px, the claim page stays inside its budget (first paint, under 100 KB of JavaScript), and the concurrency test passes.

### Phase 5: products on the page (after Phase 4, about a week)
- Products: photo, name, price, description, Sold out.
- **Add to my booking** (one bill, paid and collected at the appointment) or **Buy now** by transfer to the owner's bank, confirmed in Check payments.
- Shows on Today, Money and the customer's page, with a receipt.
- **Done when:** a customer can add a product to a booking and buy one alone, and the owner sees both in Money.

### Phase 6: go to market (when Phase 5 is done)
- Final check of every screen at 375px, the legal pages live with the lawyer's wording, the sales script and the "Coming later" list.
- **The build stops.** Selling, owners' bugs and the numbers each week:
  1. Businesses with a real customer booking through Tikka that week.
  2. Owners paying for Spark, and how many renew after 3 months.
  3. Customers who open the assistant from WhatsApp.
  4. Money Spark chased and bookings the assistant took.

### Coming later (what owners can look forward to)
After the CAC: Spark inside WhatsApp, one inbox for WhatsApp and Instagram, fully automatic reminders. Then, by demand: quotes and instalments for bridal, packages and gift cards, client galleries for photographers, staff calendars. Spark gets WhatsApp at no extra cost.

### Honest timing
About 8 weeks of building, from 17 Dec to about mid-February, with a short break at Christmas. It slips if Phase 2 or 3 finds Spark making mistakes: **Spark being right comes before the dates.** Selling runs the whole time from Phase 1.
