# How Nigerian merchant fintechs make money from transfer, cash and POS businesses

Scope: Nigeria, as of early December 2026. Many vendor pricing pages (paystack.com/pricing, techcabal.com articles) returned 403 to the fetcher, so several figures come from search snippets of official pages. Each one is flagged. Vendor self-reported numbers are marked "vendor claim".

## 1. Dedicated virtual accounts (DVA) / "pay with transfer": mechanics, fees, regulation

### Takeaway
Each business, or each customer of a business, can get its own bank account number that auto-confirms transfers by webhook. Paystack DVA charges 1% capped at ₦300 per payment, but only for registered Nigerian businesses, and the account sits at a partner bank (Wema, Paystack-Titan). One-off "Pay with Transfer" (a temporary account per checkout) is priced like cards (about 1.5% + ₦100, capped at ₦2,000). For a platform like Tikka, DVAs are technically the best fit for the transfer habit. The catch is that the platform holds the merchant relationship and the money first, which pushes it into Paystack's KYC and CBN licensing territory.

### Cited Findings
- Paystack DVA: "a business can reserve bank account numbers for customers to pay into by bank transfer". Each transfer appears as a transaction in the dashboard and fires webhooks. Fee 1% per transaction, capped at ₦300. Only "Nigeria-based registered businesses" can use it. Limit of 1,000 virtual accounts (more on request). Partner banks: Paystack-Titan and Wema. Needs the customer's phone, full name and email. Financial services, betting and "general services" businesses must also validate their customers through the API — [Paystack support: Dedicated virtual accounts](https://support.paystack.com/en/articles/2124866)
- The 1% capped at ₦300 DVA rate also appears on Paystack's pricing page (search snippet only; the page returned 403 to the fetcher) and in Paystack's launch post for Titan-backed virtual accounts — [Paystack DVA docs](https://paystack.com/docs/payments/dedicated-virtual-accounts/); [Paystack blog: Introducing Virtual Accounts, with Paystack-Titan](https://paystack.com/blog/product-engineering/paystack-titan)
- Pay with Transfer and DVA are different products. Pay with Transfer makes a temporary account for one charge, which expires after payment or a timeout. A DVA is reusable and belongs to a customer. Pay with Transfer works in Nigeria and Ghana — [Paystack docs: Pay with Transfer](https://paystack.com/docs/v2/payments/channels/pwt)
- Pay with Transfer pricing: Paystack's blog and a 2020 Technext piece say it costs the same as cards (local rate 1.5% + ₦100, ₦100 waived under ₦2,500, capped at ₦2,000). The bank's own transfer fee to the customer (CBN maximum ₦10 under ₦5,000, ₦25 for ₦5,001–₦50,000, ₦50 above) comes from the customer's bank, not Paystack — [Paystack blog: Introducing Pay with Transfer](https://paystack.com/blog/product-engineering/pay-with-transfer); [Paystack support: transaction charges](https://support.paystack.com/hc/en-us/articles/360009881920); [Technext 2020](https://technext.ng/2020/07/09/how-paystack-is-enabling-nigerians-make-international-payments-with-bank-transfers/)
- Paystack payouts (Transfers): ₦10 for ₦5,000 and below, ₦25 for ₦5,001–₦50,000. The ₦50 band above ₦50,000 is standard industry knowledge but was not visible in the snippet — [Paystack support: Transfers pricing](https://support.paystack.com/en/articles/2130370)
- Stamp duty: Paystack must deduct a flat ₦50 stamp duty on NGN transfers of ₦10,000 and above under the Nigeria Tax Act 2025 and does not keep it — [Paystack support: Stamp Duty Charge on NGN Transfers](https://support.paystack.com/en/articles/7573314)
- Monnify (Moniepoint's gateway) offers "reserved accounts" (a static account number per customer). Its support pricing lists bank transfer collection at 1.5% capped at ₦2,000, with a ₦500 flat option. No setup or maintenance fees, and the merchant can choose whether the customer or the merchant pays the fee. The exact reserved-account rate is only shown in the dashboard after sign-up — [Monnify pricing](https://monnify.com/pricing); [Monnify support: pricing](https://support.monnify.com/topics/intro-to-monnify-236/pricing-499); [Monnify: Setting up reserved accounts](https://support.monnify.com/topics/payment-collection-196/setting-up-reserved-accounts-614)
- Monnify processed about $18bn in payments in 2025 (vendor claim, via AllAfrica) — [AllAfrica, June 2026](https://allafrica.com/stories/202606150739.html)
- Flutterwave virtual accounts are NGN and GHS only, either dynamic (one per checkout) or static (reusable per customer). Pricing is unclear: one review gives 2% local (1.4% + 0.6% platform fee). An aggregator lists a flat ~₦50 for bank transfer through virtual NUBANs (unverified, and labelled USD by mistake). A 2026 guide says Flutterwave raised its local NGN fees from 11 April 2025 without giving figures — [Flutterwave docs: NGN virtual accounts](https://developer.flutterwave.com/docs/ngn-virtual-accounts); [apis.io Flutterwave plans (unverified)](https://apis.io/plans/flutterwave/flutterwave-plans-pricing/); [brands.ng 2026 guide](https://brands.ng/blog/best-payment-systems-for-online-business-in-nigeria-2026-guide/)
- Regulation (CBN circular, 12 March 2026, in force around 1 July 2026 per a law firm summary): applies to banks, fintechs and PSPs. Online account openings must be checked in real time against the BVN and NIN databases, with liveness checks. New accounts or newly activated apps have a ₦20,000 limit during a cooling period. BVN database access stays limited to CBN-licensed institutions. A BVN can be watchlisted for up to 24 hours. BVN phone-number changes are limited to once in a lifetime — [Mondaq: CBN guidelines on instant payment and mobile banking security](https://www.mondaq.com/nigeria/financial-services/1773436/key-regulatory-update-cbn-guidelines-on-instant-payment-functionalities-and-mobile-banking-security); [Aluko & Oyebode PDF](https://aluko-oyebode.com/wp-content/uploads/2026/08/The-Central-Bank-of-Nigeria-Introduces-New-Instant-Payment-Security-Requirements.pdf); [Nairametrics, 13 Mar 2026](https://nairametrics.com/2026/03/13/cbn-sets-n20000-transaction-limit-for-new-mobile-banking-app-activations/); [TechCabal: BVN phone changes](https://techcabal.com/?p=183746)
- Licence risk is real: the CBN fined Paystack ₦250m because Zap, a consumer wallet-like product, was operated beyond the scope of Paystack's Switch and Processor licence. Zap was later repositioned as a payment option inside Paystack Checkout — [TechCabal (es) on Zap](https://techcabal.com/es/2025/03/25/zap-por-paystack/); [The Condia: Paystack revives Zap](https://thecondia.com/paystack-revives-zap-eight-months-after/)

### Inferences
- The cheapest "works with transfers" option for Tikka is a DVA per business or per booking through Paystack, at 1% capped at ₦300 (a ₦30,000 deposit costs ₦300, a ₦5,000 one costs ₦50). That is cheaper for large tickets than the card-rate 1.5% + ₦100 that Tikka's current checkout and pay links probably pay.
- Paystack DVAs are tied to the integrating Paystack business (Tikka), not to each subaccount. The money lands in Tikka's Paystack balance and would then have to be paid out to the business (₦10–₦50 each, plus ₦50 stamp duty at ₦10,000 and above). Tikka would be collecting on behalf of businesses, which is the "non-bank holding funds" line that the Paystack Zap fine shows the CBN polices. Whether DVA payments can split to a subaccount automatically needs confirming with Paystack. This is an open question, not established.
- The "registered business" requirement applies to Tikka itself as the integrator, not to each owner. Owners' identity is already covered by Tikka's KYC (`business_kyc`).
- A transfer to a reserved account auto-confirms by webhook. That removes the main pain of manual transfers, the owner checking their bank app for "did it come in?", without asking the customer to change habit. They still "send to an account number".

### Gaps
- Paystack's live pricing page (paystack.com/pricing) and the TechCabal pages blocked the fetcher (403). The ₦50 payout band and current Pay with Transfer pricing are not directly confirmed.
- Whether a Paystack DVA can settle directly to a split subaccount was not found.
- Kuda, Providus and Wema direct virtual-account (BaaS) pricing: no public figures found. These are usually negotiated.
- Settlement times for DVA (Paystack is usually T+1 for local) are not confirmed on the DVA page.
- I did not retrieve the full CBN circular text on virtual accounts or wallets for non-banks.

## 2. Moniepoint, OPay, PalmPay: how they earn and why merchants trust them

### Takeaway
The winners make money from many tiny fees (POS purchase fees, about 0.5% capped at ₦1,000; agent cash-out fees; ₦10 transfer fees after a free allowance) and from lending and float on very large volumes. They do not make it from subscriptions. Trust comes from being physically present (agents, terminals), instant settlement into an account the merchant controls, and a bank licence (Moniepoint MFB, OPay and PalmPay as MMOs or MFBs).

### Cited Findings
- Moniepoint 2025 (vendor claims): processed ₦412 trillion and 14 billion+ transactions, serves 6 million+ businesses and 16 million+ individuals, claims to power 8 of every 10 in-person POS payments in Nigeria, and disbursed $700m+ in MSME loans in 2025 — [Techpoint: Moniepoint 2025 report](https://techpoint.africa/news/moniepoint-2025-report/); [Billionaires.Africa, Feb 2026](https://www.billionaires.africa/2026/02/04/nigerian-entrepreneur-tosin-eniolorundas-moniepoint-processed-297-billion-in-2025)
- Moniepoint's revenue split is not published. TechCabal estimates a transaction take rate of 0.1–0.5% depending on channel mix and regulatory caps, and models interest income near ₦180bn at about 20% rates (an estimate, not a disclosure). CB Insights lists 2025 revenue at $100m (method unknown, treat with caution) — [TechCabal: Moniepoint went from PoS scale to full-stack lock-in](https://techcabal.com/?p=180023) (summary via search; the page blocked the fetcher); [CB Insights](https://www.cbinsights.com/company/teamapt/financials)
- Moniepoint terminals are leased, not sold. One review says the merchant must keep up about ₦80,000 a day in volume or the device can be repossessed. Upfront costs reported at ₦15,500 (mPOS) to ₦22,500 (Android), or ₦21,500 including caution, logistics and insurance. Prices doubled during the FX crunch (2024) — [Pulse.ng review, Jan 2025](https://www.pulse.ng/story/moniepoint-pos-review-charges-and-pricing-2025012912061907608); [Legit.ng: PoS prices double](https://www.legit.ng/business-economy/industry/1676888-pos-prices-double-moniepoint-opay-palmpay-banks-raise-cost-terminals-fx-crunch)
- Merchant POS fee structure: Moniepoint's "purchase" feature is capped at ₦1,000. Sterling Bank and Kuda POS charge 0.5% capped at ₦1,000. Agent withdrawals cost 0.5% up to ₦20,000, then about ₦100 flat above (Moniepoint blog). The older CBN e-payment guideline capped merchant service charges at 1.25%, maximum ₦2,000 — [Legit.ng: Moniepoint charges](https://www.legit.ng/ask-legit/guides/1649476-how-calculate-moniepoint-charges-what-agent-fees); [Sterling OneCollect form](https://sterling.ng/wp-content/uploads/2024/08/OneCollect-POS-Onboarding-Form.pdf); [CBN e-payment channels guidelines 2020](https://www.cbn.gov.ng/Out/2020/CCD/Reviewed%20and%20Approved%20Guidelines%20on%20Operations%20of%20Electronic%20Payment%20Channels%20in%20Nigeria%202020.pdf)
- OPay FY2025 (reported August 2026, ahead of a planned US IPO): revenue $536.3m (up 161%), net profit $72.47m after a $50.98m loss in FY2024 (2024 revenue $205.7m). Operating income moved from a $35.1m loss to a $107.1m profit. Monthly actives rose from 25.1m to 39.3m. Nigeria is 88.1% of revenue. OPay has 1m+ merchants (2024 vendor claim). No breakdown of fee and lending income was disclosed — [Nairametrics, 13 Aug 2026](https://nairametrics.com/2026/08/13/opay-swings-to-profit-in-fy2025-as-revenue-surges-161-to-536-3-million); [Nairametrics: OPay transactions $358bn](https://nairametrics.com/2026/08/13/opay-transactions-more-than-double-to-358-billion-as-ipo-nears/); [IT Edge News commentary](https://www.itedgenews.africa/is-opay-really-okay-beyond-the-fintechs-72m-reported-profit/)
- OPay made transfers free until June 2023, then charged ₦10 after the third transfer a day. PalmPay still offered free transfers (TechCabal correction note). PalmPay had about 16m monthly actives in 2024 (MD claim) and $63.9m revenue in 2023 — [TechCabal: OPay, PalmPay lead ₦20.7trn mobile money boom, Aug 2025](https://techcabal.com/2025/08/25/opay-palmpay-lead-20trn-mobile-money-boom/)
- Why they gained trust: bank apps crashed while OPay and PalmPay kept working, and they captured the mobile money rush (₦20.7trn) — [TechCabal Aug 2025](https://techcabal.com/2025/08/25/opay-palmpay-lead-20trn-mobile-money-boom/)
- Rules tightened: CBN agent banking guidelines of 6 Oct 2025 cap customer cash-out at ₦100,000 a day and ₦500,000 a week, and ₦1.2m a day per agent. From 1 April 2026 each agent works with only one principal, and agent activity must be separate from merchant transactions. POS terminals had to be geo-tagged by 20 Oct 2025 — [BusinessDay: 10 things PoS agents need to know](https://businessday.ng/news/article/10-things-pos-agents-need-to-know-under-cbns-new-guideline/); [ICIR](https://www.icirnigeria.org/cbn-caps-pos-agents-daily-transactions-at-%e2%82%a61-2m-insists-on-geo-tagging-of-operators/); [CBN guideline PDF](https://www.cbn.gov.ng/Out/2025/CCD/CIRCULAR%20AND%20GUIDELINES%20FOR%20THE%20OPERATIONS%20OF%20AGENT%20BANKING%20IN%20NIGERIA%20OCTOBER%206%202025.pdf)

### Inferences
- The money in Nigerian merchant payments sits with licensed players at huge volume and very low take rates (0.1–0.5%), plus lending. A booking app cannot compete there. It should treat Moniepoint and OPay accounts as where its businesses' money already lives, and send transfers into them.
- Many beauty and photography owners already hold a Moniepoint or OPay business account. A booking flow that shows "Transfer to [business's own Moniepoint account]" and lets the owner confirm with one tap (or auto-match) works with that habit.

### Gaps
- No audited Moniepoint revenue or profit for 2025, and no SME-only user counts for OPay or PalmPay.
- Moniepoint and OPay business-account features (e.g. sub-accounts or a per-customer reference that a third-party app can read) and any partner APIs for third-party apps were not researched.

## 3. Merchant software: Bumpa, Selar, Paystack Commerce, Kippa and others

### Takeaway
The SME software that survives charges a subscription in naira paid quarterly or yearly (Bumpa), or a percentage per sale (Selar, 4–10%), and it sits on Paystack, Flutterwave or Monnify rails. Products that tried to own payments or agent banking themselves (KippaPay) collapsed on margins and fraud after the naira devaluation. Bumpa ended its free plan in November 2025, which suggests "free forever, monetise later" did not convert.

### Cited Findings
- Bumpa phased out its free plan effective 19 November 2025. Users must renew or upgrade to keep store data — [Bumpa support: Free plan phase-out](https://support.getbumpa.com/support/solutions/articles/150000216385-bumpa-free-plan-phase-out-effective-19th-november-2025-)
- Bumpa prices (August 2024; later figures not found): Starter ₦15,000 a quarter, Pro ₦30,000 a quarter, Growth ₦250,000 a year (yearly only). Up to 20% off for longer plans. 14-day free trial, then the store is deactivated unless the user subscribes. Naira payments through Bumpa cost 1.5%, settled within 24 hours — [Bumpa blog: slight change to subscription plans](https://getbumpa.com/blog/weve-made-a-slight-change-to-bumpa-subscription-plans); [Bumpa pricing](https://getbumpa.com/pricing); [Bumpa payment methods guide](https://www.getbumpa.com/blog/how-to-collect-payments-business-complete-guide-to-bumpa-payment-methods)
- Selar (bootstrapped, $4m+ platform with 21 staff as of Jan 2024): commission of 4–6% on African currencies and 7% on USD (2024). Selar's own blog says from 4% on NGN up to 10% for USD and GHS. Paid tiers Pro, Turbo, TurboPlus and Enterprise; in 2021, Pro was ₦12,000 a month and Turbo ₦22,500 a month (likely out of date). Payouts: NGN in 1–6 days, USD and GBP after 10 days. In 2021 it had 17k users and $270k revenue — [TechCabal: Bootstrapped hustle, Selar, Jan 2024](https://techcabal.com/2024/01/24/selar-africa-creator-economy/); [Selar vs Gumroad](https://selar.com/blog/selar-vs-gumroad/); [Techpoint 2021](https://techpoint.africa/2021/01/13/selar-building-africa-passion-economy); [Selar help: payouts](https://help.selar.com/portal/en/kb/articles/payout-conversion-structure-17-6-2024)
- Paystack Commerce and Storefront still exist as free seller pages; Paystack earns through its payment fees. No evidence they were discontinued — [Paystack Commerce](https://paystack.com/commerce); [Paystack support: Storefront](https://support.paystack.com/hc/en-us/articles/360017856000-How-do-I-set-up-a-Storefront-)
- Kippa (October 2023) shut KippaPay, its agency banking and offline payments product with about 15,000 agents at its peak, and laid off about 40 staff. The CEO said naira devaluation "ate deeply into our margins". It kept bookkeeping and business registration, then lost ₦30m to internal fraud tied to KippaPay and scrapped severance (January 2024). It later pivoted to edtech (AI courses over messaging apps; date not confirmed) — [Techpoint, Oct 2023](https://techpoint.africa/2023/10/19/nigerian-fintech-startup-kippa-to-shut-down-offline-payment-product-to-lay-off-employees-in-december/); [TechCabal: why Kippa left agency banking](https://techcabal.com/2023/10/19/why-kippa-left-agency-banking/); [TechCabal: ₦30m fraud](https://techcabal.com/2024/01/15/kippa-loses-millions-to-fraud/); [TechCabal: Kippa pivots to edtech](https://techcabal.com/?p=127496)

### Inferences
- Comparable SME tools charge about ₦5,000–₦10,000 a month equivalent (Bumpa Starter is about ₦5,000 a month billed quarterly as of 2024). Tikka Plus at ₦10,000 a month sits at Bumpa Pro level, at the top of what small Nigerian sellers pay. Quarterly or yearly prepay with a discount is the local norm.
- Per-sale commissions are accepted where the platform clearly brings the sale (Selar, 4%+). That supports Tikka's customer-paid 5% fee on deposits, which the platform brings, more than a fee on transfers the business would have received anyway.
- Lesson from Kippa: don't run cash or agent infrastructure. Margins are thin, it is exposed to FX, and fraud risk is high.

### Gaps
- Not researched for lack of tool budget: Brass (reportedly sold in 2024 after trouble), Prospa, Sabi, TradeDepot, Flutterwave Store pricing and status. The report writer should not assert facts about these from these notes.
- Bumpa's 2025–2026 naira prices and user counts were not found.

## 4. Lending and BNPL to small merchants

### Takeaway
Lending is where the big players make money (Moniepoint disbursed $700m+ to MSMEs in 2025). Standalone SME lenders have died or pivoted: Lidya closed in October 2025, and Payhippo became Rivy (clean energy) in March 2025. Lending needs a licence, cheap capital and payments data the lender controls. That is not a fit for an early-stage booking app, except as a referral partner.

### Cited Findings
- Moniepoint: $700m+ MSME loans disbursed in 2025 (vendor claim) — [Techpoint: Moniepoint 2025 report](https://techpoint.africa/news/moniepoint-2025-report/)
- Lidya ceased operations in October 2025, citing "severe financial distress". Its Lidya Collect product froze customers' funds. It had failed to make payroll and lost leaders in 2024. It raised about $16.5m in total and had made 32,000+ loans worth about $150m by September 2021 — [Nairametrics, 24 Oct 2025](https://nairametrics.com/2025/10/24/nigerias-lending-startup-lidya-shuts-down-after-nine-years/)
- Payhippo did not shut down. It dropped SME lending and rebranded as Rivy with $4m (equity and debt) for clean energy financing (March 2025). The CEO claimed an NPL ratio under 1% (vendor claim). Coverage points to the "complex realities" of SME lending — [Techeconomy tag page](https://techeconomy.ng/tag/payhippo/feed/); [Legit.ng: 5 Nigerian fintechs that shut down](https://legit.ng/business-economy/technology/1736816-5-nigerian-fintech-startups-shut-3-years-raising-millions-funding)
- BNPL and "pay small small": CDcare offers zero-interest instalments on gadgets and appliances and releases the product only after half is paid (save-then-get), dealing directly with distributors. CredPal's interest-free period is funded by merchant fees. Merchants generally absorb the cost of interest-free credit — [Techpoint: save to pay later](https://techpoint.africa/2023/01/23/save-to-pay-later-bnpl/); [TechCabal on BNPL](https://techcabal.com/?p=128757); [TechCrunch: CredPal $15m, 2022](https://techcrunch.com/2022/03/29/nigerias-credpal-secures-15m-in-debt-and-equity-to-scale-its-bnpl-product-across-africa)

### Inferences
- The "save to pay later" model (CDcare) fits services well: a bride pays a bridal makeup or photography package in instalments before the event date, and the service happens once it's paid. Tikka takes no credit risk, it is lay-away, and the customer fee per instalment fits the existing 5% customer fee. Instalment plans for event-day bookings are a low-risk, transfer-friendly add-on.
- Avoid lending directly. If wanted, refer owners to a licensed lender for a fee.

### Gaps
- No Carbon SME-lending unit economics, and no published default rates for Nigerian SME lending beyond the vendor claim above.
- Paystack "installments" as a product: no source found.

## 5. Float and interest, message credits, other revenue lines

### Takeaway
Float income needs a licence to hold funds (MFB or MMO). For Moniepoint it is modelled as a major line (about ₦180bn gross interest, an estimate). A non-licensed app cannot legally earn it. Message credits (SMS/WhatsApp) are a common add-on, but I found no Nigerian merchant-tool price data in this round.

### Cited Findings
- TechCabal models Moniepoint's gross interest income near ₦180bn at about 20% rates (estimate) — [TechCabal: Moniepoint full-stack lock-in](https://techcabal.com/?p=180023)
- Paystack's ₦250m fine for Zap shows that wallet-like holding of funds outside licence scope is enforced — [The Condia](https://thecondia.com/paystack-revives-zap-eight-months-after/)

### Inferences
- Tikka should not hold balances to earn float. Settling straight to the business's subaccount, as it already does, keeps it out of licensing scope.

### Gaps
- No sources gathered on SMS or WhatsApp credit pricing by Nigerian SME tools (e.g. Bumpa's messaging add-ons, Termii rates). Not researched due to tool budget.

## 6. Fee tolerance: what merchants and customers accept

### Takeaway
Nigerians notice and complain about small fixed charges: the ₦50 EMTL in 2024 drew grumbling on OPay, Moniepoint and Kuda, and OPay ending free transfers was news. Yet they pay large percentage cash-out fees when there is no alternative (₦3,000–₦6,000 to withdraw ₦100,000 at POS agents). Since 1 January 2026 the sender pays ₦50 stamp duty on transfers of ₦10,000 and above, on top of the ₦10–₦50 bank fee. So a customer paying a deposit by plain transfer already pays about ₦60–₦100. Fees are tolerated when they are small, flat and visible, and when they buy convenience or certainty.

### Cited Findings
- From 1 January 2026, under the Nigeria Tax Act 2025, the ₦50 EMTL is replaced by a flat ₦50 stamp duty paid by the sender, not the receiver, on transfers of ₦10,000 and above. TechCabal: "your ₦50,000 transfer will cost ₦100" (bank fee plus stamp duty). States take 55% and the federal government 10% — [Techeconomy: stamp duty replaces EMTL](https://techeconomy.ng/stamp-duty-replaces-emtl-sender-to-bear-%E2%82%A650-charge-on-bank-transfers/); [TechCabal, 22 Dec 2025](https://techcabal.com/2025/12/22/why-your-50000-transfer-will-cost-100-from-2026/)
- The EMTL raised ₦84.97bn in six months (2025). The cumulative ₦50 charge was framed as ₦796bn for government — [TechCabal Aug 2025](https://techcabal.com/2025/08/12/nigeria-nets-₦84-97-billion-in-six-months/); [TechCabal: How a ₦50 charge adds up](https://techcabal.com/?p=168670)
- 2024: customers of OPay, Moniepoint and Kuda "grumbling" when fintechs started deducting the ₦50 levy — [Techloy](https://techloy.com/50-naira-transfer-levy-hits-nigerian-fintech-users); [Legit.ng](https://www.legit.ng/business-economy/economy/1629045-accounts-exempted-fgs-electronic-money-transfer-levy-pos-operators-charges)
- POS cash-out: about ₦3,000 for a ₦100,000 withdrawal (Jan 2025), up to ₦6,000+ after the December 2024 limits. Agent withdrawal fees are not capped by the CBN (as of Jan 2025) — [TechCabal, 8 Jan 2025](https://techcabal.com/2025/01/08/how-much-nigerians-pay-pos-agents/); [TechCabal, 18 Dec 2024](https://techcabal.com/2024/12/18/pos-agents-may-raise-charges/)
- OPay's ₦10 fee after three free transfers a day (from June 2023) was newsworthy, and PalmPay kept free transfers as a selling point — [TechCabal Aug 2025](https://techcabal.com/2025/08/25/opay-palmpay-lead-20trn-mobile-money-boom/)
- Monnify lets merchants choose who pays the fee, customer or merchant, which shows customer-borne fees are a normal option in Nigeria — [Monnify support: pricing](https://support.monnify.com/topics/intro-to-monnify-236/pricing-499)

### Inferences
- A customer paying a ₦10,000 deposit by plain bank transfer pays about ₦75 in bank fee and stamp duty and gets no proof or auto-confirmation. Through Tikka's checkout they pay ₦500 (5%, minimum ₦150). The gap is large enough that a DVA or transfer route with a smaller flat fee (e.g. ₦100–₦200) may convert better than a percentage, because fixed small charges are what Nigerians are used to.
- Owners already accept 0.5% capped at ₦1,000 on POS and 1.5% on Bumpa or Paystack. A capped, flat-feeling fee matches what they know.

### Gaps
- No survey data on willingness to pay a booking or deposit fee specifically.
- Public reaction to the 2026 sender-pays stamp duty change was not found.
