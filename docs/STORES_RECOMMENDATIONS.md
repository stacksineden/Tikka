# Tikka Stores: recommendations

Written 21 Dec 2026 for the Stores work (stores.usetikka.com). Based on a look at the live site, the
research below, and the founder's notes: sellers have their own store manager (products, stock, money,
alerts), AI photo retouching is a paid extra, and store analytics must be there.

## What the research says (short)

- People pay for stores. Agencies quote about ₦450,000 to ₦1,500,000 for one; Bumpa has 100,000+
  merchants paying ₦15,000 to ₦30,000 a quarter. Free tools (Paystack Storefront, Selar) are for people
  who want to build it themselves: not our buyer.
- Our real competitor is the freelance web designer. We are about a third of the price and done in hours.
  ₦150,000 may be underpriced; keep it for the first stores, then test higher.
- About 56% of small businesses sell online only through social media (GSMA, quoted secondhand).
- The sale closes on WhatsApp: in one Lagos fashion case, 67% of orders came through WhatsApp. Many brand
  sites end up as lookbooks, and most tracked Nigerian stores make under $100 a month. A store only pays
  off if it brings orders, so getting orders is the product.

## 1. Positioning and the site

1. Say it as "An agency-quality store, built in hours, at a fraction of the price", not "an online store
   app". The comparison is the web designer, not Bumpa.
2. Keep every category, worded as products: "Hair and beauty products" (wigs, bundles, skincare, lash
   kits), "Bridal and aso-ebi" (dresses, robes, gele, aso-ebi).
3. One line for people who sell their time: "Do bookings and appointments? Tikka takes them, with
   deposits, free." linking to usetikka.com. A business can use both.
4. Best fit: sellers with items from about ₦20,000 up, and sellers who've outgrown DMs (20+ orders a day).
   Say it in the pitch.
5. Put a price on Care. "Ask us" turns every renewal into a negotiation. Include the domain renewal.

## 2. What's included, so "in hours" always holds

1. The clock starts when the seller has sent everything: photos, prices, sizes, logo.
2. A set number of products in the ₦150,000 (for example 40); more as a paid batch.
3. Offer retouching at that moment ("Your photos look blurry? We'll polish them, ₦X each"), priced per
   image with a pack price (for example 10 images).
4. A written list of what Care covers, so the team isn't doing free data entry.

## 3. Getting customers for the seller (the most important part)

In order of what will bring the most orders first:

1. **Order on WhatsApp, on every product.** Next to "Add to bag": opens the seller's WhatsApp with the
   product, size, colour and price written. Customers browse the store and finish where they're
   comfortable. Every WhatsApp order is still counted in analytics (tap counted, source kept).
2. **The launch kit, in every build.** On launch day: the link in their Instagram bio and WhatsApp
   catalogue; ready-made WhatsApp status and Instagram images with their best products, prices and link
   (one tap to save); a launch code for their first customers; a check-in at 7 and 30 days ("How many
   orders so far?").
3. **Share a product.** Every product has a share button that makes a status-sized image (photo, name,
   price, link). Sellers post products daily; make it one tap.
4. **Promo codes, with one code per creator.** Codes the seller makes (₦ off or % off, a minimum, an end
   date, how many uses). The big one for Nigeria: a code per influencer or stylist ("ADA10") so the seller
   sees exactly which creator brought which orders and how much. That's how sellers here already market.
5. **Aso-ebi group orders.** Our "group buy", made for how Nigerians actually buy together. A bride or
   celebrant picks the fabric or outfit and gets one link for her guests; each guest opens it, picks her
   size and pays her own share; the seller sees one group with who paid and who hasn't, and the celebrant
   sees the list too. A deadline, and a group price once enough people join if the seller wants. Nobody
   else does this well; it's a real reason to choose Tikka Stores.
6. **"Held for you" reminders.** An order already holds stock for 24 hours: send the seller a list of
   unpaid holds with a ready-written WhatsApp message ("Your 2 pieces are held until 6pm"), sent from the
   seller's own phone.
7. **Bring a friend.** A customer who bought gets a link: the friend gets ₦X off their first order, the
   customer gets ₦X off their next once the friend pays. Once per friend.
8. **Back in stock and new arrivals.** Customers tick "Tell me when it's back" or "Tell me about new
   pieces" (opt-in). The seller sees the count and gets a ready message for their WhatsApp broadcast list.
9. **Loyalty for repeat buyers.** The number is the card: every paid order is a stamp, a reward after N
   orders. Reuse the idea from Tikka's loyalty card (no points, no sign-up).

Not first: classic "Groupon" deals (deep discounts to strangers) train buyers to wait for a deal and hurt
premium sellers. Aso-ebi group orders give the group buying without the cheapening.

## 4. Store analytics (must have)

Made for owners who aren't tech-savvy: one screen, big numbers, plain words, phone first.

**The top of the screen:** This week · This month · Last month
- Visitors (one per person per day)
- Orders and money received (only confirmed payments)
- What share of visitors ordered ("3 in every 100 visitors ordered")
- Compared with the same days before (up or down)

**Where they came from:** Instagram, WhatsApp, TikTok, Google, typed the link, each creator's code.
Use the referrer and `?ref=`/UTM tags in the links we hand them (the launch kit's links are tagged).

**What sells:**
- Most viewed products, most ordered, viewed a lot but never ordered (fix the price or the photos)
- Added to bag but not paid, held and released

**Codes and creators:** for each code: orders, money, average order. "ADA10 brought 12 orders, ₦340,000."

**Customers:** new vs returning, top customers, who hasn't bought in 60 days.

**WhatsApp orders:** taps on Order on WhatsApp per product, so stores aren't judged only on the bag.

**Alerts:** a weekly summary by push or WhatsApp ("This week: 840 visitors, 19 orders, ₦612,000. Top:
Ankara wrap dress."). Orders and payments alert as they come in (already built).

**How to build it:** our own light event table (page view, product view, add to bag, WhatsApp tap,
order, paid), no heavy trackers on the store (they slow pages on mobile data). One visit per visitor per
day, visitor id hashed. No customer phone numbers or names in the events. Optional: the seller can add
their own Meta Pixel for ads, off by default.

## 5. Running it without the founder

1. One person owns Stores and is the only way in for sellers. A separate WhatsApp number for Stores.
2. A simple tracker, looked at weekly: requests, paid, building, live, first order, Care due, retouching
   sold.
3. Bugs and wishes come in one at a time with a screenshot, marked "broken" or "wish".
4. A fixed engineering block each week. Outside it, only something that stops orders or payments.
5. Every feature is built once for all stores. One seller's special request is a priced custom job or a no.
6. Reuse what Tikka already has where it fits: payment alerts, "I've sent it" transfers, status images,
   loyalty.

## 6. Legal and admin

1. Stores' own terms, checked by the lawyer: the build as a paid service, paying in 3 months (what happens
   if month 2 isn't paid), no refund once building starts, the domain in the seller's name, what Care
   covers.
2. It sits under Tikka Limited (the CAC registration covers it).

## 7. How we'll know it works

- Days from going live to the first order (the one number that matters)
- Orders in the first 30 days per store
- Care renewals
- Retouching and extras sold per store
- Hours the founder spent on Stores each week (should stay small)
