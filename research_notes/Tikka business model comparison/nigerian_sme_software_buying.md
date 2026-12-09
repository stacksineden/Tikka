# How Nigerian small businesses buy and keep paying for business software, and which pricing models have worked

Researched 4 Dec 2026. This file adds new evidence to the earlier notes in `research_notes/Tikka monetization and trust/nigerian_merchant_fintech.md` and `research_notes/Tikka strategy rethink/sme_tool_case_studies.md`. Those notes already cover: Bumpa ending its free plan (19 Nov 2025), Bumpa's 2024 prices (headline figures only), Selar's 4–10% commission, Kippa closing KippaPay (Oct 2023), Lidya closing (Oct 2025), Payhippo becoming Rivy, Botglam's ₦5k–₦15k tiers, and global freemium and churn benchmarks. They are not repeated here except where new detail changes the picture.

Source labels: **[vendor]** means the company's own page or marketing. **[sponsored]** means paid content. **[anecdote]** means a forum post or a single review. **[press]** means independent reporting.

---

## 1. How Nigerian small businesses prefer to pay for software: billing period, auto-renew or manual, auto-debit, top-ups

### Takeaway
Nigerian SME software has moved to **prepaid naira plans paid by hand, usually three months or more**. Bumpa and Nile sell quarterly at the shortest. Catlog still sells monthly but discounts longer periods. Renewal is usually manual (transfer, USSD, QR or card). Card auto-renew is optional and only works on naira cards. Prepaid credit wallets, which work like airtime top-ups, are common for usage add-ons such as SMS credits and Jiji boosts. Bumpa's own stated reason for dropping monthly plans was that monthly payers kept missing renewals.

### Cited Findings
**Billing period**
- **Bumpa (pricing page, read Dec 2026):** Starter ₦15,000 a quarter (about ₦5,000 a month) and Pro ₦30,000 a quarter (about ₦10,000 a month). Growth, Scale and Premium are not sold quarterly; Scale and Premium are "Book a demo". The FAQ says plans are "billed quarterly, bi-annually or annually" and that monthly payment isn't available. It offers "up to 20%" off a yearly plan. — [Bumpa pricing](https://getbumpa.com/pricing) [vendor]
- **Bumpa (support table, longer periods):** Starter ₦15,000 a quarter, ₦28,000 for 6 months, ₦55,000 a year. Pro ₦30,000 / ₦55,000 / ₦105,000. Growth ₦150,000 for 6 months or ₦250,000 a year. Scale ₦750,000 a year. The page is undated ("Mon, 21 Sep"). — [Bumpa support: Subscription plans](https://support.getbumpa.com/support/solutions/articles/150000193102-bumpa-subscription-plans) [vendor]
- **Bumpa dropped the one-month plan from 1 Nov 2023** (blog dated 25 Oct 2023). Stated reasons:
  - Monthly payers often missed renewals and the grace-period reminders. Their accounts then fell back to the free tier, which disrupted sales, staff access and website links.
  - The "full value" of a plan comes after the first month.
  - Bulk buying saves "as much as 10,000 naira in a year".
  - Monthly subscribers were moved onto a three-month plan at their next billing unless they cancelled.
  — [Bumpa blog: slight change to subscription plans](https://www.getbumpa.com/blog/weve-made-a-slight-change-to-bumpa-subscription-plans) [vendor]
- **Nile (usenile.co, a commerce "operating system" for merchants):** Starter ₦10,000, Growth ₦15,000 and Premium ₦25,000, each for 3 months. These are upfront totals, not monthly rates. 6 months saves 10% and a year saves 20%. The pricing page shows **no free plan and no free trial**, only a free nile.ng subdomain. Payment-gateway fees are charged separately. — [Nile pricing](https://usenile.co/pricing) [vendor]
- **Catlog** still sells monthly, with discounts of 7% for a quarter, 10% for 6 months and 12% for a year:

  | Plan | Monthly | Quarterly | Yearly |
  |---|---|---|---|
  | Lite | ₦2,750 | ₦7,675 | ₦28,050 |
  | Basic | ₦6,500 | ₦18,135 | ₦66,300 |
  | Business+ | ₦12,500 | ₦34,875 | ₦127,500 |
  | Business Pro | ₦25,000 | ₦69,750 | ₦255,000 |

  It has a 3-day free trial with no card needed. — [Catlog help: How much does Catlog cost](https://intercom.help/catlog/en/articles/11573808-how-much-does-catlog-cost) [vendor]
  - Catlog has changed its trial length and prices over time. An older Notion help page listed ₦7,500 a month with a 7-day trial ([Catlog Notion help, older](https://catlog-help-center.notion.site/How-much-does-Catlog-cost-26dc2a0dc3c545f0990ac9e5f3afd9f1)). In 2022 Catlog charged ₦900 a month ([TechCabal, Apr 2022](https://techcabal.com/2022/04/07/catlog-wants-to-improve-social-commerce-in-nigeria/)) [press]. Its entry price has roughly tripled since 2022, partly in line with naira inflation.
- **Selar** added quarterly and biannual billing for Pro, which saves 9% compared with monthly. — [Selar blog: quarterly and biannual subscription](https://selar.com/blog/?p=3942) [vendor]
  - An undated Selar post lists a free tier, Pro ₦12,000 a month, Turbo ₦22,500 a month, and 20% off yearly. — [Selar vs Gumroad blog](https://selar.com/blog/?p=5153) [vendor, may be outdated]

**Auto-renew or manual payment**
- Bumpa takes card, bank transfer, QR code or USSD. "Renewals are not automatic, except for card payments where you don't cancel the subscription." It accepts naira or US dollars. — [Bumpa pricing FAQ](https://getbumpa.com/pricing) [vendor]
- **Jiji** (Nigeria's largest classifieds site) sells prepaid "Boost" packages paid from an in-app **balance**:
  - Auto-renewal is offered at the Boost price minus 5%.
  - If the price goes up, Jiji asks the seller to confirm the new price, and auto-renewal stops if they don't.
  — [Jiji FAQ: Boost auto-renewal](https://jiji.ng/faq/boost-auto-renewal) [vendor]
  - This is a wallet-plus-discounted-auto-renew model that Nigerian sellers already use.
  - One 2026 Trustpilot reviewer felt misled about a VIP Gold package. — [Trustpilot Jiji.ng](https://se.trustpilot.com/review/jiji.ng) [anecdote]

**Auto-debit and international cards**
- Paystack has a **Direct Debit** product (with NIBSS, the national interbank settlement system) that debits a bank account rather than a card:
  - The customer gives a mandate during a first transaction.
  - It works only for Nigerian businesses and supported banks, and support has to switch it on.
  - Paystack's status page logged a 3-day partial outage, "Delay in Activating Direct Debit Mandates" (undated).
  — [Paystack Direct Debit docs](https://paystack.com/docs/payments/direct-debit/); [Paystack status incident](https://status.paystack.com/cmq0oq8ox018wnwa6mfyf9xoc) [vendor]
- Nigerian cards often fail on dollar-billed SaaS such as Shopify:
  - Shopify community threads from Lagos merchants show cards declined, and one asks how to pay without a credit card. Shopify only "forwarded feedback". — [Shopify Community](https://community.shopify.com/t/how-can-i-make-subscription-payments-in-lagos-nigeria-without-a-credit-card/230554); [Shopify Community: card rejected](https://community.shopify.com/t/why-is-my-card-constantly-rejected-when-subscribing-to-a-basic-plan/213126) [anecdote]
  - Bumpa's comparison page says Nigerian debit cards "get declined on Shopify's billing system regularly" and that merchants fall back on virtual dollar cards. — [Bumpa vs Shopify](https://www.getbumpa.com/blog/bumpa-vs-shopify) [vendor, a competitor]
- Payment-vendor blogs say:
  - Nigerian banks were built for one-off international purchases, not recurring ones.
  - Customers dislike giving standing permission to debit their card.
  - Paying by transfer is the usual fallback when a card is declined.
  - e-mandates fail less often than cards but need more paperwork.
  - Quarterly and annual cycles, and renewals away from month-end, reduce failures.
  None of these give a measured Nigerian failure rate. — [Go-Mailer: SaaS dunning in Nigeria](https://blog.go-mailer.com/dunning-emails-nigeria-saas-recovery/); [Linestech: app subscriptions](https://www.linestech.com.ng/blog/how-to-build-a-mobile-app-with-subscriptions/) [vendor blogs]

**Top-ups and credits**
- Bumpa sells prepaid **messaging credits**:
  - Starter includes 100 credits, Pro 200 and Growth 1,000.
  - One listed bundle is 100,000 credits for ₦110,000, and the minimum purchase is 1,000 credits.
  - An SMS costs 8 credits.
  - Credits that come with a plan expire with the plan; credits bought separately never expire.
  — [Bumpa support: Messaging credits](https://support.getbumpa.com/support/solutions/articles/150000164532-messaging-credits) [vendor]
- Meta ads from Nigeria are usually paid prepaid, by loading funds before ads run. — [EverTry: paying for Instagram ads](https://evertry.co/blog/how-to-pay-for-instagram-ads-in-nigeria/) [vendor]

### Inferences
- The local norm is: **naira, prepaid, paid by hand, three months or more, with a discount for paying longer, and grace-period reminders**.
  - Model B's "₦10,000 a month, no auto-renew" sits against this norm. Bumpa found exactly that design leaked customers through missed renewals.
  - If Tikka keeps monthly Plus, the evidence supports adding a prepaid 3-month option at a visible discount, and sending reminders before expiry on WhatsApp, since email reminders get missed.
- Model C (Bumpa or Nile-style quarterly) matches how these owners already pay for e-commerce tools. But Bumpa and Nile serve product sellers with stock and orders. That the same norm applies to a solo lash tech is an untested assumption.
- Card auto-renew is the exception, not the norm. Jiji's "renew at minus 5%, confirm if the price rises" is a local example of opt-in auto-renew that owners accept.
- A prepaid wallet or credit model is familiar (Bumpa credits, Jiji balance, prepaid Meta ads). It could fit usage items such as extra drops or extra messages better than a subscription.

### Gaps
- No published Nigerian data on card auto-renew failure rates, or on what share of SME subscribers renew by transfer versus card.
- Mainstack's pricing could not be confirmed. Sources only say it is transaction-led with a subscription tier "rolling out" ([Launch Africa profile](https://www.launchafrica.vc/mainstack)).
- No 2025–2026 pricing found for Kippa, Brass or Vendease.

---

## 2. Which tools charged subscriptions and grew, which stayed free and earned another way, and which failed or pivoted

### Takeaway
Subscription tools that survive are small and cheap, and almost all are about selling, not bookkeeping: Bumpa, Catlog, Nile, Selar's paid tiers. The big payment players now sell software subscriptions too: Moniepoint launched **Moniebook** at about ₦6,000 to ₦8,500 a month in Dec 2025, sold by field agents. "Free tool, earn on transactions" is the model of Paystack Storefront, Selar's free tier and newer entrants such as Oloja. The failures in 2023–2026 were mostly money-holding fintechs: Thepeer, Brass, Prospa's withdrawal delays, Lidya and Klump. Pure software pricing was rarely the cause. Thepeer is the clearest case of a product that never found paying customers.

### Cited Findings
**Charged a subscription and kept going**
- **Bumpa:**
  - In July 2024 the CEO announced a "significant" increase to Starter and Pro, delayed because "everything was becoming more expensive for everyone in the country". Merchants were offered up to a year at the old price if they paid now. — [Bumpa CEO's desk, 4 Jul 2024](https://www.getbumpa.com/blog/from-the-ceos-desk-i-just-launched-support-business-owner-campaign) [vendor]
  - The new prices started on 20 Aug 2024, and existing plans kept their rate until renewal. — [Bumpa blog: new subscription updates](https://getbumpa.com/blog/bumpas-new-subscription-updates) [vendor]
  - The free plan ended on 19 Nov 2025. What free users lost:
    - Free users can no longer act in the app.
    - Free websites were taken down.
    - Free-plan data is deleted by the end of March 2026 unless the user upgrades.
    - Paid users' data is kept for 1 year after a plan lapses.
    - The only reason given was "a faster, safer, and more reliable experience". No conversion discount was offered; users were pointed to a "Bumpa Specialist".
    — [Bumpa free plan phase-out](https://support.getbumpa.com/support/solutions/articles/150000216385-bumpa-free-plan-phase-out-effective-19th-november-2025-) [vendor]
  - The pricing page FAQ still says lapsed subscribers "are immediately reverted to the free plan", which is inconsistent with the phase-out. — [Bumpa pricing](https://getbumpa.com/pricing)
  - Bumpa is adding credit: in May 2026 it launched Bumpa Capital with VendorCredit. — [Nairametrics, 6 May 2026](https://nairametrics.com/2026/05/06/bumpa-and-vendorcredit-partner-to-launch-bumpa-capital-expanding-credit-access-for-nigerian-smes/) [press]
  - No independent figures for Bumpa's paying subscribers or revenue were found. Bumpa's own 2025 report says stores created rose 18.34% over 2024. — [Bumpa e-commerce report 2025](https://www.getbumpa.com/e-commerce-reports-2025) [vendor]
- **Moniepoint Moniebook** (launched Dec 2025): business software for inventory, POS, bookkeeping and multiple branches. Core costs ₦6,000 a month and Pro ₦8,500 a month, with add-ons such as extra registers, branches and implementation support. — [Techpoint](https://techpoint.africa/news/moniepoint-introduces-moniebook/); [MoneyCentral](https://moneycentral.com.ng/markets/article/moniepoint-mfb-launches-moniebook-an-msme-solution-to-unify-payments-and-bookkeeping/) [press, reporting launch prices]
  - Nigeria's largest merchant-payments company charging a monthly fee for software shows that a monthly subscription is viable when it comes with payments and a sales force.
- **Afiari** (software for FMCG retailers): from ₦60,000 a year, plus a one-time ₦40,000 fee for onboarding, training and a stock count done by field agents. — [Techpoint feature](https://techpoint.africa/feature/afiari-startup-feature/) [press]
- **Catlog** went from ₦900 a month in 2022 to ₦2,750–₦25,000 a month across four tiers. — [TechCabal 2022](https://techcabal.com/2022/04/07/catlog-wants-to-improve-social-commerce-in-nigeria/); [Catlog help](https://intercom.help/catlog/en/articles/11573808-how-much-does-catlog-cost)

**Free tool, earning on transactions or float**
- **Paystack Storefront** is "completely free to use… no setup fees, or subscription fees" and charges only per sale: 1.5% + ₦100, capped at ₦2,000 for local payments. — [Paystack Storefront](https://paystack.com/storefront); [Paystack pricing](https://paystack.com/pricing) [vendor]
- **Selar** takes 4% + ₦50 per naira sale on top of its subscription tiers. Its free tier earns only through this commission. — [Selar help: payout structure](https://help.selar.com/portal/en/kb/articles/payout-conversion-structure-17-6-2024) [vendor]
- **Oloja by Payxy** (June 2026) is a free store and business tool with no subscription, earning "transparent transaction fees" when merchants sell. The article is sponsored and gives no fee amounts. — [BusinessDay sponsored post, 12 Jun 2026](https://businessday.ng/brands-advertising/article/why-nigerian-small-business-owners-are-switching-to-oloja/) [sponsored]
- **Kudi → Nomba:**
  - Kudi started as a chatbot for transfers, bills and airtime, then moved into agency banking with POS terminals.
  - In 2022 it rebranded as Nomba, adding business tools, payments, savings and banking.
  - Nomba raised $30m in May 2023.
  — [Disrupt Africa, Apr 2022](https://disrupt-africa.com/2022/04/22/nigerias-kudi-becomes-nomba-as-it-transitions-into-omni-channel-payments-platform); [TechCrunch, May 2023](https://techcrunch.com/2023/05/02/african-payment-service-provider-nomba-raises-30m-backed-by-base10-partners-and-shopify) [press]
  - The lesson: the consumer chat product didn't make money; transaction volume from businesses did.

**Failed, sold or in trouble (new detail beyond the earlier notes)**
- **Thepeer** (shut down 1 Apr 2024):
  - Founders cited slow customer onboarding and regulation, and returned part of the funds.
  - The CEO said onboarding would not reach "a fast enough rate" for enough revenue.
  - TechCabal reported revenue under $650 from January to October 2023 against about $17,000 a month in spending.
  - A co-founder later alleged missing funds; the CEO disputes this.
  — [TechCabal, 1 Apr 2024](https://techcabal.com/2024/04/01/thepeer-shuts-down/); [TechCabal: returns $357k](https://techcabal.com/2024/09/09/thepeer-returns-357000-as-investors-move-on/); [WeeTracker, Oct 2025](https://weetracker.com/2025/10/30/thepeer-shutdown-cofounder-alleges-missing-funds-cover-up/) [press]
- **Brass** (SME business banking):
  - Customers struggled to withdraw deposits in 2023, and withdrawals stopped by mid-2024.
  - A Paystack-led group (with PiggyVest, Ventures Platform and P1) bought it in May 2024, and the founders left.
  - Since then it has had layoffs and stopped onboarding new users.
  - In June 2026 it began moving customers into Paystack Microfinance Bank, by 31 Jul 2026.
  — [TechCabal, 28 May 2024](https://techcabal.com/2024/05/28/paystack-leads-investors-in-brass-acquistion/); [Techpoint: Brass relaunch, Mar 2025](https://techpoint.africa/2025/03/05/brass-plans-q1-2025-relaunch/); [TechCabal, 1 Jun 2026](https://techcabal.com/2026/06/01/brass-moves-to-paystack-mfb/) [press]
- **Prospa** (YC-backed SME banking plus software) failed to process withdrawals for the second time in five months (June 2024). A July 2025 profile still describes it as operating. No 2026 status found. — [TechCabal, 13 Jun 2024](https://techcabal.com/2024/06/13/yc-backed-prospa-delayed-withdrawals/); [We Are Tech Africa, 2025](https://www.wearetech.africa/en/fils-uk/solutions/nigeria-s-prospa-supports-smes-with-loans-and-smart-financial-tools) [press]
- **Klump** (buy now, pay later) shut down after five years. — [Nairametrics, 26 Oct 2026](https://nairametrics.com/2026/10/26/nigerian-bnpl-startup-klump-shuts-down-after-five-years/) [press]

### Inferences
- In Nigeria, failure clusters around **holding other people's money or lending** (Brass, Prospa, Lidya, Klump, KippaPay), not around charging small subscriptions. Tikka's approach (Paystack subaccounts, never holding funds) avoids the main way these companies died.
- Moniebook (₦6,000–₦8,500 a month, field sales) and Bumpa (₦5,000–₦10,000 a month equivalent, prepaid) bracket the price band that sells. Tikka Plus at ₦10,000 a month sits at the top of it.
- Free plus a transaction fee is a crowded, credible position (Paystack Storefront, Selar free, Oloja). Paystack itself gives away a free storefront, so a free Tikka booking page is not a differentiator alone. It has to bring bookings and deposits.
- Bumpa ended its free plan after about 4.5 years and more than 7,000 merchants in its first months ([Nairametrics, Sep 2021](https://nairametrics.com/2021/09/02/deal-bumpa-raises-200000-pre-seed-round-to-empower-small-business-owners/)). Removing a free tier is what an established product does after building a base, not a launch-stage model. That argues against Model C (no free plan) for Tikka now.

### Gaps
- No data on how many Bumpa free users converted after the phase-out, or on any public backlash. Searches found no X or Nairaland threads.
- No conversion or churn data for Moniebook.
- Kippa's current (2025–2026) status and model weren't found. Only the Oct 2023 KippaPay closure in the earlier notes is reliable.
- Vendease's restructuring wasn't researched; it is B2B food supply, not SME SaaS.

---

## 3. Free trial vs freemium, price points that sell (₦3,000–₦15,000 a month), and reactions to price increases

### Takeaway
There is no independent Nigerian data on trial or freemium conversion. Vendor claims put African trial-to-paid conversion at 3–4%, rising to 7–10% with nurture emails. Published Nigerian SME tool prices cluster at **₦2,750–₦12,500 a month for entry and mid tiers**. Large price increases have been absorbed when sweetened with "lock in the old price by prepaying" and "your rate holds until renewal". Telecoms' 50% hike in 2025 drew outrage but small drops in usage.

### Cited Findings
**Trials**

| Tool | Trial | Source |
|---|---|---|
| Bumpa | 14 days | [Bumpa support](https://support.getbumpa.com/support/solutions/articles/150000193102-bumpa-subscription-plans) |
| Catlog | 3 days, no card (now) | [Catlog help](https://intercom.help/catlog/en/articles/11573808-how-much-does-catlog-cost) |
| Nile | None | [Nile pricing](https://usenile.co/pricing) |

- Trial lengths vary widely, and nobody has published conversion results.
- A Lagos agency recommends 14-day trials (7 days is "too short", 30 lets users forget), and treats monthly churn above 15% as a sign the price is too high or the product too weak. — [Launchpad.ng](https://launchpad.ng/resources/saas-pricing-tiers-africa) [vendor/agency opinion]
- An agency claims African SaaS trial-to-paid conversion is about 3–4%, and 7–10% with lifecycle emails. — [Clickate](https://clickate.com/industry/saas-marketing) [vendor]
- A Nigerian B2B case study claims trial conversion rose from 12% to 29% after email nurture. — [Busnurd](https://busnurd.com/case-studies/saas-email-marketing-conversion/) [vendor, self-reported]
- Pricing in dollars works as a hidden price rise when the naira falls, which drives involuntary churn. Local-currency pricing is the standard advice. — [Startbutton](https://www.startbutton.africa/blog/why-your-saas-converts-everywhere-except-africa) [vendor]

**Monthly-equivalent price points on sale now (December 2026 unless noted)**

| Tool | Tier | Monthly equivalent | Note | Source |
|---|---|---|---|---|
| Catlog | Lite | ₦2,750 | Paid monthly | [Catlog help](https://intercom.help/catlog/en/articles/11573808-how-much-does-catlog-cost) |
| Nile | Starter | ≈₦3,333 | ₦10,000 a quarter | [Nile pricing](https://usenile.co/pricing) |
| Bumpa | Starter | ≈₦4,583–₦5,000 | Prepaid yearly or quarterly | [Bumpa support](https://support.getbumpa.com/support/solutions/articles/150000193102-bumpa-subscription-plans) |
| Nile | Growth | ≈₦5,000 | ₦15,000 a quarter | [Nile pricing](https://usenile.co/pricing) |
| Moniebook | Core | ₦6,000 | Dec 2025 launch price | [Techpoint](https://techpoint.africa/news/moniepoint-introduces-moniebook/) |
| Catlog | Basic | ₦6,500 | Paid monthly | [Catlog help](https://intercom.help/catlog/en/articles/11573808-how-much-does-catlog-cost) |
| Nile | Premium | ≈₦8,333 | ₦25,000 a quarter | [Nile pricing](https://usenile.co/pricing) |
| Moniebook | Pro | ₦8,500 | Dec 2025 launch price | [Techpoint](https://techpoint.africa/news/moniepoint-introduces-moniebook/) |
| Bumpa | Pro | ≈₦8,750–₦10,000 | Prepaid yearly or quarterly | [Bumpa support](https://support.getbumpa.com/support/solutions/articles/150000193102-bumpa-subscription-plans) |
| Selar | Pro | ₦12,000 | Undated | [Selar blog](https://selar.com/blog/?p=5153) |
| Catlog | Business+ | ₦12,500 | Paid monthly | [Catlog help](https://intercom.help/catlog/en/articles/11573808-how-much-does-catlog-cost) |
| Botglam | Paid tiers | ₦5,000–₦15,000 | From the earlier notes | [Earlier notes: sme_tool_case_studies.md](../Tikka%20strategy%20rethink/sme_tool_case_studies.md) |

**Price increases**
- **Bumpa (2024):** the size of the Starter and Pro increase isn't confirmed.
  - A search summary said one older support article listed Pro at "₦15,000/Quarter", against ₦30,000 now. That would mean Pro doubled, but I could not confirm it.
  - The older support article I fetched shows Starter as "₦15,00" (a typo) and Pro at ₦30,000. — [Bumpa support, older article](https://support.getbumpa.com/support/solutions/articles/150000024383-bumpa-subscription-plans) [vendor]
  - The tactics used: advance notice, a window to prepay up to a year at the old price, and existing plans holding their price until renewal. — [Bumpa CEO's desk](https://www.getbumpa.com/blog/from-the-ceos-desk-i-just-launched-support-business-owner-campaign); [Bumpa new subscription updates](https://getbumpa.com/blog/bumpas-new-subscription-updates) [vendor]
- **Mobile data (Feb 2025):** the NCC (the telecoms regulator) approved a 50% tariff rise.
  - MTN's 1GB went from ₦200 to ₦350 (BusinessDay), and its 20GB plan from ₦5,500 to ₦7,500.
  - Some plans rose by far more than 50% and drew consumer outrage.
  - Internet usage "dipped slightly" afterwards, while MTN and Airtel's revenue per user jumped 32%.
  — [Nairametrics, 11 Feb 2025](https://nairametrics.com/2025/02/11/mtn-increases-data-price-as-telcos-implement-approved-50-hike/); [Leadership](https://leadership.ng/amid-consumer-outrage-mtn-raises-data-sms-prices); [BusinessDay: usage dips slightly](https://businessday.ng/technology/article/nigerias-internet-usage-dips-slightly-after-50-tariff-hike/); [TechCabal: ARPU up 32%](https://techcabal.com/?p=166010) [press]
- **Jiji** asks the seller to confirm before auto-renewing at a higher price. — [Jiji FAQ](https://jiji.ng/faq/boost-auto-renewal) [vendor]

### Inferences
- **₦5,000–₦10,000 a month equivalent is the proven band.** ₦10,000 a month is at its top, the same as Bumpa Pro (quarterly) and above Moniebook Pro (₦8,500).
- Model B's "first month free" fits with Bumpa's 14-day trial and the agency advice. But "no auto-renew" combined with monthly billing is the exact combination Bumpa abandoned in 2023.
- Model A (customer pays 5%, owner pays nothing) avoids the subscription-collection problem entirely. Owner-facing price evidence is mostly irrelevant to it, except for Plus.
- When a price must rise, the local playbook is: a grandfather period, "prepay now at the old price", and naira-only pricing.

### Gaps
- No independent Nigerian or African SME data on trial or freemium conversion, or on monthly churn. All the figures above are vendor claims.
- No measured reaction to Bumpa's price increase or free-plan removal: no churn figures, no public threads found.
- No evidence on whether Nigerian owners prefer monthly at a higher effective price or quarterly at a lower one. Bumpa's renewal leakage is the only data point, and it is self-reported.

---

## 4. What makes Nigerian owners pay: tools that bring sales vs bookkeeping, sales-assisted vs self-serve, WhatsApp support, local agents

### Takeaway
Independent survey data shows strong interest in all-in-one payments-plus-management tools but low use. Visa's 2026 survey found 94% interested and 29% using one, and the main barriers given were contentment with manual methods, fear of disruption and distrust of one provider, not price. The commercial evidence points to **tools tied to selling and payments, sold by people**. Moniepoint uses field agents with subscription targets, Afiari charges for in-person onboarding, and Bumpa routes conversions through a "Bumpa Specialist".

### Cited Findings
**Survey evidence: Visa "Pay and Get Paid 2026"**
- 251 Nigerian SMEs, face-to-face interviews, March–April 2026. Visa has a commercial interest, and the sample is small.
- 29% use platforms that combine payments with business management; 94% find an all-in-one appealing.
- Pain points: tracking unpaid invoices 14%, payroll records 19%, financial reports 16%.
- Barriers to adopting: satisfied with manual processes 8%, worried about disruption 8%, distrust relying on one provider 7%. The article reports no cost barrier.
- Among current users, 93% are satisfied and 88% report efficiency gains.
— [ThisDay, 11 Nov 2026](https://www.thisdaylive.com/2026/11/11/nigerian-smes-face-digital-management-gap-despite-widespread-adoption-of-electronic-payments-visa-report-shows/); [BusinessDay](https://businessday.ng/technology/article/only-29-of-nigerian-smes-use-integrated-business-payment-platforms-visa/) [press reporting a vendor survey]

**Sales-assisted selling**
- **Moniepoint's Moniebook field sales job:**
  - Agents find businesses in an assigned area, demo the software and sign them up, then hand them to onboarding.
  - The target is **10 new subscriptions a month per agent**, and the role needs 2+ years of field sales experience.
  — [Moniepoint Greenhouse job listing](https://job-boards.eu.greenhouse.io/moniepoint/jobs/5020192101) [vendor]
- **Afiari** charges ₦40,000 once for onboarding, training and a stock count by field agents, on top of ₦60,000 a year. Owners pay for human setup. — [Techpoint](https://techpoint.africa/feature/afiari-startup-feature/) [press]
- **Bumpa** sends lapsed free users to a "Bumpa Specialist" to choose a plan and complete payment. — [Bumpa free plan phase-out](https://support.getbumpa.com/support/solutions/articles/150000216385-bumpa-free-plan-phase-out-effective-19th-november-2025-) [vendor]
  - It also runs town halls, pop-ups and giveaways ("up to ₦500,000 in giveaways each week for 10 weeks"). — [Bumpa CEO's desk](https://www.getbumpa.com/blog/from-the-ceos-desk-i-just-launched-support-business-owner-campaign) [vendor]
  - Bumpa says most merchants use only 20–30% of the app. — [Bumpa blog: when to upgrade](https://www.getbumpa.com/blog/when-to-upgrade-bumpa-plan) [vendor]

**WhatsApp as the interface**
- Ava Books runs bookkeeping inside WhatsApp: record sales and expenses, send invoices, track balances. — [Guardian NG](https://guardian.ng/?p=2854653) [press]
- BusinessDay argues WhatsApp is already the main channel for sales conversations and order confirmations. — [BusinessDay: MSMEs tap WhatsApp](https://businessday.ng/technology/article/msmes-tap-whatsapp-to-unlock-revenue-streams/) [press]
- Jollof Boss is piloting WhatsApp plus Paystack chat commerce. — [Techpoint brandpress](https://techpoint.africa/brandpress/jollof-boss-launches-whatsapp-paystack-pilot-testing-chat-commerce-for-african-smes/) [sponsored]

**Who pays for what**
- **Thepeer** never found paying users for infrastructure without visible sales value: under $650 revenue in 10 months. — [TechCabal](https://techcabal.com/2024/04/01/thepeer-shuts-down/) [press]
- **Jiji's paid Boost tiers** are sold purely on reach ("up to 5X" for Premium, "up to 7X" for VIP): sellers pay prepaid for more buyers seeing them. — [Jiji FAQ: upgrade boost](https://jiji.ng/faq/upgrade-boost) [vendor]
  - This is the closest local evidence for paying for customers. It is pay-for-exposure, not pay-per-customer.

### Inferences
- Owners pay for **more customers or more sales** (Jiji boosts, Bumpa's storefront, Selar's commission on sales it enables) and for **payments that work**. Bookkeeping alone has a weak paying record: Kippa in the earlier notes, and Visa's low pain-point percentages.
  - Tikka's paid layer should be framed around drops bringing customers and deposits cutting no-shows. "Money-tracking tools" in Model B's Plus are the weaker selling point.
- Self-serve alone has little Nigerian precedent at scale for SME software. Even Moniepoint, with millions of merchants, sells Moniebook through field agents with a 10-a-month quota, which implies high-touch, low-volume conversion.
  - For Tikka's pilot of 200 active businesses, hands-on onboarding (in person or on WhatsApp) is consistent with what works locally.
- **Model D (pay per new customer):** I found no Nigerian SME tool charging per new customer for service businesses. The local analogues are Jiji's prepaid reach boosts and per-sale commissions (Selar, Paystack Storefront). Pay-per-customer would need trusted attribution, which drops and their codes provide. But it is untested locally, and owners have reasons to dispute who counts as "new".

### Gaps
- No Nigerian data comparing conversion or retention for sales-assisted versus self-serve.
- No data on how much WhatsApp support affects renewal.
- Visa's survey did not report cost as a barrier in the press coverage; the full report wasn't retrieved.
- No Nigerian example of pay-per-new-customer pricing for service businesses was found.

---

## 5. What a typical Nigerian beauty or service business spends a month on tools, data and ads

### Takeaway
No source measures what Nigerian beauty or service businesses spend each month on software, data or ads. What exists is context:
- Margins are thin: 38% of SMEs make under ₦10,000 profit a day.
- Data costs rose about 50–75% in 2025.
- Meta ads can start at very small daily amounts plus 7.5% VAT.

### Cited Findings
**Moniepoint 2025 Informal Economy Report** (released Oct 2025)
- 38% of Nigerian SMEs make under ₦10,000 profit a day.
- 79% faced higher operating costs over the past year.
- 42% have savings to last only one month.
- 85% are sole proprietorships.
- Only about a quarter say digital payments are at least 10% of revenue.
— [TechCabal, 18 Oct 2025](https://techcabal.com/2025/10/18/moniepoint-report-38-percent-nigerias-smes-profit-below-10000-naira-daily/); [TechCabal, 17 Oct 2025](https://techcabal.com/2025/10/17/moniepoint-informal-economy-report-2025); [AllAfrica](https://allafrica.com/stories/202510150013.html) [press reporting a company survey]

**Mobile data**
- After February 2025:
  - MTN 1GB went from ₦200 to ₦350.
  - A 1.5GB monthly plan at ₦1,000 was replaced by 1.8GB at ₦1,500.
  - 20GB went from ₦5,500 to ₦7,500.
  - A 15GB weekly plan went from ₦2,000 to ₦6,000.
  - Airtel 10GB costs ₦4,000.
  — [Nairametrics](https://nairametrics.com/2025/02/11/mtn-increases-data-price-as-telcos-implement-approved-50-hike/); [TheNigeriaLawyer](https://thenigerialawyer.com/mtn-gradually-rolls-out-50-increase-as-subscribers-struggle-with-costs/); [TechCabal](https://techcabal.com/?p=151978) [press]
- A business running Instagram and WhatsApp all day plausibly spends several thousand naira a month on data. This is my inference; no survey measures it.

**Ads**
- Meta charges 7.5% VAT on Nigerian ad spend (since Dec 2021). — [Grey: Facebook ads cost in Nigeria (2026)](https://grey.co/blog/facebook-ads-cost-nigeria) [vendor blog]
- A 2025 guide puts Instagram and TikTok ads at ₦10,000–₦50,000 per campaign. (From a search summary; the page wasn't opened.) — [Techpoint guide 2025](https://techpoint.africa/?p=321165) [press/guide]
- Prepaid funding is the norm. — [EverTry](https://evertry.co/blog/how-to-pay-for-instagram-ads-in-nigeria/) [vendor]
- One guide says Instagram ads can start at about ₦500 a day. This could not be tied to a specific opened source; treat it as unverified.

**Income context**
- Salaried stylists in Lagos or Abuja are advertised at ₦70,000–₦250,000 a month, and most stylists are not salaried. Bridal and event packages cost ₦80,000–₦469,000 per booking. — [Profolio: hairstylist salary guide](https://www.profolio.ng/hairstylist/salary-guide) [aggregator]
- Spending on a "curated aesthetic" Instagram feed (photoshoots, props) is a real cost for beauty creatives. — [Zikoko: cost of an aesthetic feed](https://www.zikoko.com/?p=360616) [press, anecdotal interviews]

### Inferences
- For an owner earning ₦10,000–₦20,000 profit a day:
  - ₦10,000 a month (Plus) is about 1–3% of monthly profit.
  - That is affordable only if it visibly returns at least one extra booking a month. A single event booking (₦30,000–₦150,000+) would cover it many times over; a ₦5,000 nail fill would not.
  - This favours tying paid value to bookings and new customers, and pricing per drop or with a usage element over a flat fee for small, frequent-service businesses.
- Model A's customer-paid fee keeps the owner's monthly outlay at ₦0. That suits the Moniepoint data on thin margins and one month of savings. The cost is moved to customers paying deposits, who (per the earlier notes) are mostly paying for higher-value bookings.

### Gaps
- **No source** gives monthly spend on software, data or ads by Nigerian beauty, nail, lash, makeup, gele or photography businesses. A short survey of Tikka's own pilot businesses would be the most reliable way to fill this.
- The full Moniepoint report (informalreport.moniepoint.com) may have spending categories that the press coverage didn't include; it wasn't retrieved.
