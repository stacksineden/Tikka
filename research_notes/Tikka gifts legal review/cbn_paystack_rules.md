# CBN payments regulation and Paystack rules for Tikka service gifts

Research notes, 6 Dec 2026. Not legal advice. Primary CBN PDFs were downloaded and their text extracted locally; Paystack's own terms page (paystack.com/terms) and the PwC and TechCabal pages refused automated fetches (HTTP 403), so Paystack findings come from its help centre and developer docs.

## 1. Do closed-loop, single-merchant service vouchers fall outside CBN e-money, stored value, prepaid card and PSP licensing?

### Takeaway
No CBN instrument found gives a general written exemption for gift cards. But the CBN's card rules say outright that closed-scheme cards (issued by a merchant and usable only with that merchant) are **not payment cards**. The e-money and mobile money rules cover wallets and transferable value held in pool accounts, which a pre-paid service package redeemable at one business is not. A business selling its own prepaid service package, and taking the money straight into its own account, looks like an ordinary advance sale, not stored value. That reading is an inference: no regulator or law firm has confirmed it in writing.

### Cited Findings
- **Card Issuance Guidelines (CBN, May 2014, Ver. 2), definitions (s.17):** "Closed Scheme cards (cards issued by a merchant or institution that can only be used within that merchant or institution) are not Payment Cards." Payment cards "shall be governed by CBN rules." This is the clearest carve-out found. — [CBN Guidelines for Card Issuance and Usage in Nigeria (2014)](https://www.cbn.gov.ng/out/2014/bpsd/approved%20guidelines%20for%20card%20issuance%20and%20usage%20in%20nigeria%20.pdf)
- The same guidelines (s.3.1): only CBN-licensed banks with clearing capacity may issue payment cards. Stored value cards (s.5): minimum KYC, ₦50,000 a day load limit, ₦250,000 maximum balance. Issuers may offer stored value products in segments that include "loyalty/reward" (s.5.6), so bank-issued loyalty cards are in scope, but merchant closed-scheme cards are defined out. Cardholders can get a cash refund of the balance (s.3.7). — [CBN Card Issuance Guidelines 2014](https://www.cbn.gov.ng/out/2014/bpsd/approved%20guidelines%20for%20card%20issuance%20and%20usage%20in%20nigeria%20.pdf)
- **Revised Guidelines on Stored Value/Prepaid Card Issuance (approved 12 Sep 2012):** only deposit-taking banks or CBN-licensed institutions with clearing capacity may issue stored value or prepaid cards (s.3.1). Balances count as deposit liabilities covered by NDIC (s.3.6). Holders can get a cash refund (s.3.7). The rules apply "without regard to where actual value resides", whether a network database or a phone (s.3.10). They define "Closed Scheme" as "a card ... issued and used within a limited/closed group" but, in the 2012 text, no longer contain a closed-scheme rule. — [CBN Revised Stored Value/Prepaid Guidelines 2012](https://www.cbn.gov.ng/out/2012/ccd/circular%20iro%20stored%20value%20prepaid%20card%20issuance%20and%20operations.pdf)
- **Older 2010 version:** a search summary reports that "Stored value/prepaid card issuers and/or acquirers that wish to operate closed schemes shall obtain requisite approval from the CBN". That clause applies to licensed issuers running closed schemes, not to merchants. I could not open the 2010 PDF (404) to check it, and the 2012 revision appears to replace it. — [CBN 2010 Stored Value Guidelines (link dead)](https://cbn.gov.ng/OUT/2010/CIRCULARS/BOD/GUIDELINES%20ON%20STORED%20VALUE%20PREPAID%20CARD%20ISSUANCE%20AND%20OPERATIONS.PDF)
- **Framework and Guidelines on Mobile Money Services (CBN, July 2021):** e-money issuing, wallet creation and management, and pool account management are reserved to licensed Mobile Money Operators (s.7.2.1). Non-bank operators must be "specifically licensed by the CBN" (s.5b). The settlement account must equal all holders' unspent e-money (s.~10). Wallet KYC tiers: Tier 1 ₦50,000 a day / ₦300,000 balance; Tier 2 ₦200,000 / ₦500,000; Tier 3 ₦5,000,000 / unlimited. MMOs may not "Accept any closed scheme electronic value (e.g. airtime) as a form of deposit or payment" (s.7.2.2e). The CBN treats closed-scheme value as something different from e-money. — [CBN Mobile Money Framework July 2021](https://www.cbn.gov.ng/Out/2021/CCD/Framework%20and%20Guidelines%20on%20Mobile%20Money%20Services%20in%20Nigeria%20-%20July%202021.pdf)
- **Licence categories (CBN circular, 9 Dec 2020; consolidated requirements 2021):** four categories. Switching & Processing (₦2bn). MMO (₦2bn: e-money, wallets, pool accounts). Payment Solution Services, which covers PSSP (₦100m), PTSP (₦100m) and Super Agent (₦50m); ₦250m to hold all three. Regulatory sandbox. "Only MMOs are permitted to hold customer funds." PSSPs may "deploy payment processing gateway and portals; provide payment solutions and application development services; and provide merchant aggregation and collection services." — [Templars newsletter on the PSP Circular (Dec 2020)](https://www.templars-law.com/wp-content/uploads/2020/12/Newsletter-on-CBN-Payments-System-Circular.pdf); capital figures confirmed in [CBN Approved New Licence Categorization Requirements Consolidated 2021](https://www.cbn.gov.ng/Out/2021/CCD/Approved%20New%20Licence%20Categorization%20Requirements%20Consolidated%20-%202021.pdf)
- A Nigerian gift-card guide describes closed-loop cards as usable only at the issuing store or its chain. Gift-card resale sites argue gift cards "are not e-money" and are not virtual assets under CBN rules. These are interested commercial sources, so they are weak evidence. — [Silicon Africa](https://siliconafrica.org/types-of-gift-cards-in-nigeria/); [sellcardnow](https://sellcardnow.com/guides/is-selling-gift-cards-legal-in-nigeria)
- Consumer side: gift terms and expiry fall under the Federal Competition and Consumer Protection Act 2018, which requires clear, non-misleading terms. This comes from a secondary source. — [giftcardstonaira.ng](https://giftcardstonaira.ng/blog/is-selling-gift-cards-legal-nigeria/)

### Inferences
- What CBN rules regulate is **value held for a customer that can be spent or moved as money**: deposits, pool accounts, transferable balances, cash refund rights, NDIC cover. A Tikka gift is a fixed package of named services at one business, paid in full up front, and Tikka keeps no balance. It looks like a customer pre-paying a merchant for a service, which is commercial, not a payments activity. The 2014 definition that closed-scheme cards are "not Payment Cards" supports this directly.
- The risk goes up if the gift: (a) carries a naira amount spendable on anything at the business, which is still closed-loop but looks more like stored value; (b) can be cashed out, transferred to another business, or partly refunded to a balance; (c) is redeemable at several businesses on Tikka, which makes Tikka a multi-merchant scheme, the open or semi-closed territory that needs a licence; or (d) leaves money sitting with Tikka between payment and redemption.
- Keeping the business as the seller of record (the business's name on the gift, the business's terms, funds settled to the business's subaccount) supports the closed-loop, single-merchant reading.

### Gaps
- I found no CBN circular, FAQ or no-objection letter that expressly exempts merchant gift cards, gift vouchers or loyalty points, and no Nigerian law-firm article on gift vouchers specifically.
- I could not check the full 2020 PSP circular text for wording on "closed loop". The Templars summary does not mention one.
- I did not check whether BOFIA 2020's ban on unlicensed deposit-taking has been applied to prepaid merchant products. No source found.
- I found no 2025–2026 CBN updates that change these definitions. The CBN did issue new virtual-asset rules in 2026 ([CBN 2026 Non-Security Virtual Assets Regulations](https://www.cbn.gov.ng/Out/2026/CCD/REGULATIONS%20FOR%20THE%20OPERATIONS%20OF%20NON-SECURITY%20VIRTUAL%20ASSETS%20IN%20NIGERIA.pdf)), but I did not review them for gift cards.

## 2. Does a marketplace that collects through split payments to merchants' subaccounts need a licence (payment facilitator or aggregator)?

### Takeaway
"Merchant aggregation and collection services" is listed among the activities a CBN PSSP licence permits. Under a Paystack split, though, Paystack (the licensed processor) collects, and settles each share straight to each party's own bank account. Tikka never holds the business's funds, so Tikka is plausibly a software platform using a licensed PSP, not an aggregator itself. No written CBN guidance confirms where that line sits. The CBN's 2025 fine on Paystack shows that **holding funds** for others is what draws enforcement.

### Cited Findings
- PSSP permissible activities include "merchant aggregation and collection services". Only MMOs may hold customer funds. — [Templars (2020)](https://www.templars-law.com/wp-content/uploads/2020/12/Newsletter-on-CBN-Payments-System-Circular.pdf)
- PSSP capital is ₦100m (₦250m for the whole PSS category); MMO is ₦2bn. — [CBN consolidated licence requirements 2021](https://www.cbn.gov.ng/Out/2021/CCD/Approved%20New%20Licence%20Categorization%20Requirements%20Consolidated%20-%202021.pdf)
- Under Paystack splits, "Paystack automatically splits each payout, so the subaccount and your main account are credited with their shares at the same time". Funds go to each party's own bank account. — [Paystack: Transaction splits](https://support.paystack.com/en/articles/2132802); [Paystack docs: Split payments](https://paystack.com/docs/v2/payments/split-payments)
- **CBN v Paystack, April 2025:** the CBN fined Paystack ₦250 million over its Zap peer-to-peer app. Zap worked as a wallet, which needs a microfinance or banking licence. Paystack's switching and processing licence lets it route transactions but not hold customer funds. — [Techpoint Africa, 30 Apr 2025](https://techpoint.africa/news/paystack-fined-250m/); also reported by [TechCabal](https://techcabal.com/2025/04/30/cbn-fines-paystack/)
- Paystack's prohibited list includes "Escrow services, meaning holding funds for a buyer and seller until sale conditions are met". — [Paystack: Ineligible businesses](https://support.paystack.com/en/articles/2127042)

### Inferences
- The current Tikka design (direct split, business's subaccount, no Tikka balance, no holding until redemption) avoids the two things that trigger licensing: holding customer funds and running a balance. Holding the gift money until it's redeemed, and releasing it to the business only then, would look like escrow (prohibited by Paystack) and like holding customer funds (MMO territory). Avoid that design.
- Platforms such as Selar, Bumpa and Paystack Storefront users typically rely on Paystack's licence through subaccounts or merchant accounts. I found no source describing their legal positions.

### Gaps
- I found no CBN statement or law-firm analysis on whether a non-licensed platform taking a commission through processor splits is doing "merchant aggregation". Worth asking a fintech lawyer or Paystack.
- I found nothing on how Selar, Bumpa or Jumia (JumiaPay) are licensed for vendor payouts.

## 3. Paystack's rules: gift cards, selling for others, splits, refunds and chargebacks

### Takeaway
Paystack does not list gift cards or vouchers as prohibited, and it lists "Gift Cards" as a supported digital-goods category. The prohibited list targets unlicensed financial services, escrow, wallets in some countries, and Ponzi or lay-away schemes. Chargebacks are taken from the merchant's payouts. Paystack's help pages **do not say** whether a chargeback on a split comes from the main account (Tikka) or the subaccount (the business). Tikka's own revenue plan already assumes "from Tikka".

### Cited Findings
- The prohibited list includes unlicensed financial services; escrow services; "Annuities, lottery contracts, lay-away systems, off-shore banking"; Ponzi and pyramid schemes; currency sales without a BDC licence. Nigeria-specific: crypto trading, IMTOs, forex. It does not mention gift cards, vouchers, prepaid products, marketplaces, or selling for others. — [Paystack: Ineligible businesses](https://support.paystack.com/en/articles/2127042)
- Paystack's "Supported businesses" article lists Gift Cards under Digital Goods. This comes from a search summary; I did not open the page. — [Paystack: Supported businesses](https://support.paystack.com/hc/en-us/articles/360009972619-What-types-of-businesses-are-eligible-to-use-Paystack-)
- Other processors' practice: Amazon Payment Services prohibits gift cards usable beyond the issuing merchant and open-loop stored value. Nuvei/Klarna list vouchers and gift cards as restricted (extra checks). This suggests a multi-merchant or open-loop Tikka gift card would get closer scrutiny from Paystack. — [Amazon Payment Services FAQ](https://paymentservices.amazon.com/support-center/faq?kw=general); [Nuvei via Klarna docs](https://docs.klarna.com/acquirer/nuvei/resources/legal-and-compliance/policies-and-term-of-service/prohibited-and-restricted-businesses/)
- **Split fees:** by default the main account bears Paystack's fee; `bearer: "subaccount"` moves it. For split groups the options are account, all, subaccount, or proportional. Paystack is "not liable for payouts to an incorrect bank account". If a subaccount is deactivated, its pending payout is not sent to the main account. — [Paystack: Transaction splits](https://support.paystack.com/en/articles/2132802); [Paystack docs: single split](https://paystack.com/docs/v2/payments/split-payments/single-split)
- **Chargebacks:** an accepted or lost chargeback is "deducted from your payouts". Nigeria-based businesses "must respond to a chargeback within 16 hours, or the chargeback will be auto-accepted" (previously 24 hours). Reminders come every 4 hours. Evidence must include "service usage records", receipts, the customer's name, the amount and the card digits. Stricter rules apply to wallet, savings, lending, betting and airline businesses. — [Paystack: How to resolve chargebacks](https://support.paystack.com/en/articles/2125698)
- Paystack's help centre also mentions a CBN directive with a 72-hour maximum resolution time for Nigeria. This sits alongside the 16-hour merchant response window above: the CBN figure is for the whole resolution, Paystack's is for the merchant's reply. — [Paystack: chargebacks on holidays/weekends](https://support.paystack.com/en/articles/2125378)
- The split docs and help articles do not cover refunds or chargebacks on split payments, or who bears them. — [Paystack: Transaction splits](https://support.paystack.com/en/articles/2132802)
- By comparison, on Stripe Connect a refund on a destination charge leaves the platform covering the negative balance by default, unless it reverses the transfer. — [Stripe docs](https://docs.stripe.com/connect/marketplace/tasks/refunds-disputes)
- Tikka's own docs: "Not confirmed: whether a lost chargeback is taken from Tikka or from the subaccount. Plan as if from Tikka." (docs/REVENUE_PLAN.md:354)

### Inferences
- Gifts redeemed weeks after payment carry a longer chargeback window: a buyer can dispute before the service has been given. The best defence is a redemption record (code used at the counter, date, staff), which Tikka already produces for Tikkas. The gift's state (unused, used, expired) should be easy to export as evidence.
- If chargebacks on splits come out of Tikka's main balance (the Stripe-style default), Tikka carries the business's credit risk on every gift. That argues for the existing caps (Verified, ID checked, maximum per payment) and for written agreement from the business to repay lost disputes.

### Gaps
- How long after payment a cardholder can dispute (card-scheme windows, often around 120 days for Visa and Mastercard): no Paystack or Nigerian source found.
- Whether Paystack debits the subaccount or the main account for split chargebacks and refunds: not documented publicly. Ask Paystack support in writing.
- I could not read Paystack's full Terms of Service or Merchant Service Agreement (403), so clauses on reserves, rolling holds or marketplace use are unverified.

## 4. What changes with open-loop or money-value gift cards?

### Takeaway
A naira-value card spendable at many businesses, or one that can be cashed out or transferred, is squarely regulated. It would be e-money or stored value: issued by a bank or a licensed MMO (₦2bn capital), with KYC tiers, balance limits, NDIC-insured pool accounts, cash refund rights and NFIU reporting. Paystack would likely refuse it, or treat it as an unlicensed financial service.

### Cited Findings
- Only banks with clearing capacity may issue payment cards. Each card brand and type needs CBN approval. Stored value cards are capped at ₦250,000 balance and ₦50,000 a day, with KYC required. — [CBN Card Issuance Guidelines 2014, ss.3.1–3.2, 5](https://www.cbn.gov.ng/out/2014/bpsd/approved%20guidelines%20for%20card%20issuance%20and%20usage%20in%20nigeria%20.pdf)
- Stored value balances are deposit liabilities, NDIC-insured, with cash refund on request. Value is regulated however it's stored. — [CBN 2012 Stored Value Guidelines, ss.3.6, 3.7, 3.10](https://www.cbn.gov.ng/out/2012/ccd/circular%20iro%20stored%20value%20prepaid%20card%20issuance%20and%20operations.pdf)
- E-money issuance and pool accounts belong to MMOs. The settlement account must equal unspent balances, reconciled daily, with weekly returns to the CBN. KYC tier limits apply (₦300,000 / ₦500,000 / unlimited). — [CBN Mobile Money Framework 2021](https://www.cbn.gov.ng/Out/2021/CCD/Framework%20and%20Guidelines%20on%20Mobile%20Money%20Services%20in%20Nigeria%20-%20July%202021.pdf)
- Paystack itself was fined ₦250m for running a wallet-like product without the right licence. — [Techpoint Africa](https://techpoint.africa/news/paystack-fined-250m/)

### Inferences
- A middle option (a money-value gift usable only at one named business, paid straight to that business) stays single-merchant and closed-loop. It is close to the 2014 "closed scheme" definition but looks more like stored value than a named service package. Lower risk if it can't be cashed out or moved, and expires.
- Routes for a true open-loop product: partner with a licensed bank or MMO that issues the value (Tikka as front end), or get an MMO licence. Both are heavy. A licensed partner also needs CBN collaboration approval (Templars notes all collaborations between licensed payment companies and banks need prior CBN approval).

### Gaps
- No Nigerian source found on "semi-closed" (multi-merchant, one-programme) gift schemes. Other countries (e.g. India) regulate these separately; Nigeria's position is unclear.

## 5. Anti-money-laundering concerns and value limits

### Takeaway
Gift cards are a known laundering and scam channel in Nigeria, though the evidence is mostly about foreign open-loop cards (iTunes, Amazon, Steam) traded for naira. Stored value and card transactions are subject to NFIU reporting. I found no EFCC or NFIU rule aimed at merchant service vouchers, and no statutory value cap for closed-loop vouchers.

### Cited Findings
- EFCC (2021): cybercriminals prefer crypto and gift cards to get at illicit funds. 39% of funds were accessed through gift cards, which are hard to trace because they are not tied to a person or account. — [Technext, 3 Sep 2021](https://technext.ng/2021/09/03/efcc-says-cybercriminals-prefer-cryptos-and-gift-cards-for-accessing-ill-gotten-funds/)
- EFCC (Jan 2026) criticised banks and fintechs for letting about ₦18.7bn of fraud proceeds through without proper due diligence, and warned that institutions aiding fraud face suspension or prosecution. — [Sahara Reporters, 22 Jan 2026](https://saharareporters.com/2026/01/22/efcc-tackles-banks-fintechs-over-nigerians-loss-n187billion-fraudulent-investments)
- All stored value/prepaid and payment card transactions are subject to NFIU reporting (2012 s.3.4; 2014 s.3.6). Card issuers must run AML/CFT programmes (2014 s.3.11). Prepaid cards above stored-value limits need full KYC under the Money Laundering (Prohibition) Act (2012 s.5.2). — [CBN 2012](https://www.cbn.gov.ng/out/2012/ccd/circular%20iro%20stored%20value%20prepaid%20card%20issuance%20and%20operations.pdf); [CBN 2014](https://www.cbn.gov.ng/out/2014/bpsd/approved%20guidelines%20for%20card%20issuance%20and%20usage%20in%20nigeria%20.pdf)
- Clifford Chance's 2026 note on Nigerian financial-crime enforcement is listed as a source on current priorities. I did not read it. — [Clifford Chance (2026)](https://www.cliffordchance.com/content/dam/cliffordchance/Thought_Leadership/financial-crime-enforcement-key-issues-to-watch-in-nigeria-2026.pdf)

### Inferences
- A named-service, single-business, non-cashable gift paid by card or transfer through Paystack (which does its own KYC on the payer's bank side) is a poor laundering tool. It can't be turned back into money or spent elsewhere. The realistic risks are **stolen-card purchases** (leading to chargebacks) and **scams** (fake "gift" links impersonating businesses). Good controls: Verified, ID-checked businesses only (already required for payments), a maximum gift value (reuse `business_payments` max), velocity limits per payer, no cash-out, no transfer to other businesses.
- The CBN stored-value caps (₦250,000 balance, ₦50,000 a day) give a sensible ceiling if Tikka ever offers money-value gifts, even though they don't legally bind merchant vouchers.

### Gaps
- No EFCC, NFIU or SCUML guidance found specifically on merchant gift vouchers or limits.
- Whether a platform selling gifts would count as a Designated Non-Financial Business (SCUML registration): not researched or found.
