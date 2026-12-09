# WhatsApp-native commerce and booking: what's possible, what it costs, who built businesses on it

Researched 4 Dec 2026. Many sources are vendor blogs or rate trackers; I flag those. Where Meta's own page and a third party disagree, Meta wins and the conflict is noted.

## 1. WhatsApp Business Platform capabilities and pricing in 2025-2026 (Flows, catalogs, payments, ads, AI, Nigeria rates)

### Takeaway
Meta has charged per delivered template message since 1 Jul 2025. On 1 Oct 2026 it started charging again for service replies (the first 1,000 a month per number are free) and for utility messages sent inside the 24-hour window. In Nigeria, marketing messages cost about 7-8x utility (roughly $0.05 against $0.0067 each, about ₦75-85 against ₦10-14). Flows lets a business run multi-screen booking forms inside the chat, and Meta's AI agent now books appointments globally. In-chat payments are still limited to India and Brazil (Singapore is disputed), with no Nigeria plan found.

### Cited Findings
**Pricing model (Meta, primary)**
- Since 1 Jul 2025 Meta charges per message, not per conversation, and only when the message is delivered. Rates depend on the category (marketing, utility, authentication, service) and the recipient's country code. — [Meta: Pricing on the WhatsApp Business Platform](https://developers.facebook.com/docs/whatsapp/pricing)
- **Changes from 1 Oct 2026:**
  - Service messages are charged again. They had been free since 1 Nov 2024.
  - Each business phone number gets 1,000 free service messages a month, which don't roll over.
  - Utility messages sent inside an open customer service window are no longer free. They were free from 1 Jul 2025 until this change.
  - Eligible government and non-profit organisations keep service messages free through 31 Dec 2027.
  
  [Meta pricing page](https://developers.facebook.com/docs/whatsapp/pricing)
- **Free entry point window:** opens when a user messages from a Click-to-WhatsApp ad. Marketing, utility, authentication and service messages in it are free, and Meta's page says it "may remain open for up to 7 days". AI agent messages are still charged. — [Meta pricing page](https://developers.facebook.com/docs/whatsapp/pricing). Third-party pages still say 72 hours ([ChatMaxima](https://chatmaxima.com/whatsapp-api-pricing/nigeria/)), which may be out of date.
- **Volume tiers** apply only to utility and authentication messages. They are counted across the business portfolio and reset monthly. — [Meta pricing page](https://developers.facebook.com/docs/whatsapp/pricing)
- **Meta Business Agent replies** (AI) are billed per token at $2.00 per million tokens, about 4-5 US cents per message. — [Meta pricing page](https://developers.facebook.com/docs/whatsapp/pricing); ChatMaxima dates this to 1 Aug 2026 ([ChatMaxima](https://chatmaxima.com/whatsapp-api-pricing/nigeria/))
- **Rate changes** can only start on the first day of a quarter. The next USD rate card change is on 1 Jan 2027. — [Meta pricing page](https://developers.facebook.com/docs/whatsapp/pricing)

**Nigeria rates (third-party, verify against Meta's rate card files)**
- **Rates per message, effective 1 Oct 2026, per ChatMaxima** ([source](https://chatmaxima.com/whatsapp-api-pricing/nigeria/)):

  | Category | Rate |
  |---|---|
  | Marketing | $0.0516 |
  | Utility | $0.0067 |
  | Authentication | $0.0067 |
  | Authentication, international | $0.0750 |
  | Service, after 1,000 free a month | $0.0067 |

  - Utility and authentication volume discounts go down to about $0.0050.
  - Billing is in USD only, and Nigerian VAT may apply.
- **Conflicts:**
  - ChatMaxima says utility templates are "free inside an open 24-hour window". Meta's own page says this stopped on 1 Oct 2026, so ChatMaxima looks out of date on that point.
  - News coverage quotes about $0.0101 for utility and about $0.062 for marketing in Nigeria, or roughly ₦14 per utility message and about ₦84 per marketing message. — [Legit.ng](https://www.legit.ng/business-economy/technology/1728475-which-whatsapp-users-pay-n14-message-what-metas-billing-means-nigerians/), [search summary of Daily Trust / Sahara Reporters coverage](https://saharareporters.com/2026/08/28/whatsapp-set-start-charging-businesses-customer-messages-october-1)
  - Dubawa fact-checked the viral "N14 per message" claim as misleading for ordinary users: the charge applies to businesses on the API, not to people chatting. — [Dubawa](https://dubawa.org/misleading-whatsapp-not-set-to-charge-nigerians-n14-per-message/)

**Flows (booking forms inside the chat)**
- Meta's Flows Builder has a "Book an appointment" template with screens for appointment details (location, date and time drop-downs that unlock in order), user details, a summary and terms. — [Meta developer blog, Feb 2024](https://developers.facebook.com/blog/post/2024/02/27/appointments-with-whatsapp-flows/)
- A data-exchange endpoint can supply live data, such as free times from the business's own calendar.
  - Requests are signed, and payloads are encrypted with the business's key.
  - The finished Flow comes back to the business's webhook as an `nfm_reply` message.
  - Published Flows can't be edited.
  - Flows need a verified account with Flows enabled.
  
  [Meta developer blog](https://developers.facebook.com/blog/post/2024/02/27/appointments-with-whatsapp-flows/)

**Business AI / Meta Business Agent**
- The agent answers customer questions, suggests products, books appointments, qualifies leads and hands over to a human when needed.
  - It became available globally in June 2026, after nearly two years of testing in India and Mexico.
  - It is coming to Instagram DMs.
  - Planned features include calendar management and surfacing businesses in searches.
  - It is included in some WhatsApp Business Premium tiers; large businesses pay per token.
  
  [TechCrunch, 3 Jun 2026](https://www.techcrunch.com/2026/06/03/metas-ai-agent-for-whatsapp-business-is-now-available-globally/)
- Meta launched "Business AI on WhatsApp" for Indian small businesses in May 2026, with eligibility criteria. — [Meta newsroom](https://about.fb.com/news/2026/05/introducing-business-ai-on-whatsapp-for-small-businesses/)
- In about September 2026, WhatsApp ran a Nigeria campaign, "Power your hustle with WhatsApp Business". It featured businesses in Lagos, Ibadan and Abuja and included a masterclass on Meta Business Agent and ads that send customers to WhatsApp. — [WeAreTech Africa](https://www.wearetech.africa/en/fils-uk/brief/brief-simple/whatsapp-launches-campaign-to-support-small-businesses-in-nigeria), [TechEconomy](https://techeconomy.ng/meet-nigerian-womenpreneur-spotlighted-in-power-your-hustle-with-whatsapp-business-campaign)
- A Meta-commissioned study claims 14 million Nigerian SMEs used Meta's apps to start or grow their business in 2025 (company-sourced figure). — [Leadership](https://leadership.ng/?p=693749), [TechBuild Africa](https://techbuild.africa/nigerian-businesses-meta-impact-820m/)

**Payments inside WhatsApp**
- **India** (UPI) and **Brazil** (Pix, payment links and QR codes) are the live markets for business payments. One 2026 source says Brazil stopped direct in-chat card payments for new purchases in January 2026, while Pix and payment links continue. — [AeroChat country status (vendor blog)](https://aerochat.ai/blog/whatsapp-pay-for-ecommerce-country-by-country-status), [Infobip](https://www.infobip.com/blog/whatsapp-payments)
- **Singapore:** TechCrunch reported in-app business payments in May 2023 (Stripe, cards and PayNow) ([TechCrunch](https://techcrunch.com/2023/05/08/whatsapp-now-allows-singapore-based-users-to-pay-businesses-within-the-app)). Infobip now describes "limited partner-led pilots only" ([Infobip](https://www.infobip.com/blog/whatsapp-payments)). Status disputed.
- **New countries:** none officially announced; only a beta hint of a new payments section. — [WABetaInfo](https://wabetainfo.com/whatsapp-may-expand-payments-to-more-countries/)

**Coexistence (one number on the Business app and the API)**
- Meta's Coexistence feature lets an existing WhatsApp Business app number also run on the Cloud API.
  - Messages sent from the app stay free.
  - The app and the API don't share the 24-hour window state.
  - Throughput is capped at 20 API messages per second.
  - Only existing Business app numbers qualify.
  
  [Telnyx docs](https://developers.telnyx.com/docs/messaging/whatsapp/coexistence), [360dialog docs](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence), [Infobip docs](https://www.infobip.com/docs/whatsapp/manage-integration/coexistence) (these are provider docs, not Meta's)

### Inferences
- **What Tikka pays per message, by flow** (based on Meta's model and ChatMaxima's Nigeria rates):
  - A claim starts with the customer messaging in, so Tikka's card reply is a service message: free up to 1,000 a month per number, then about $0.0067 (about ₦10).
  - Expiry reminders, thank-yous and the owner's daily summary are utility templates at about ₦10-14 each.
  - Drop-live alerts are marketing at about ₦75-85 each, which is the expensive line. At ₦10,000 a drop, 100 drop-live alerts cost about ₦8,000.
- **Flows as an extra, not a replacement:** a Flow could take a booking inside the chat, with Tikka's server supplying free times through the data endpoint. But deposits would still need a Paystack link, because Nigeria has no WhatsApp Pay.
- **Meta's AI agent is a competitor:** it now does free-text booking and Q&A for small businesses. A booking app's edge has to be what WhatsApp lacks in Nigeria: deposits, a calendar with capacity, no-show rules and a ledger.
- **Coexistence matters for owners:** they could keep their own Business app chats while a platform sends confirmations through the API on the same number. Window state isn't shared, though, which complicates costs.

### Gaps
- I couldn't read Meta's official Nigeria rate card files (the PDF/CSV linked from the pricing page). The Nigeria rates above come from third parties and differ by up to about 50% for utility.
- No confirmed Nigeria availability date or eligibility rules for Meta Business Agent / Business AI, and no Premium tier prices for Nigeria.
- No official current count of WhatsApp Business users. Meta's last figure was 200M+ monthly users of the Business app (June 2023) ([Infobip stats round-up](https://www.infobip.com/blog/whatsapp-statistics-2025-global-usage-market-overview)).
- I did not confirm which catalog or Flows features are limited by country.

## 2. Companies built on WhatsApp (global platforms and Nigeria)

### Takeaway
The proven business model is SaaS on top of Meta's per-message fees: about $40-250 a month per business, with message fees passed through. The winners are B2B messaging platforms (Gupshup, Wati, AiSensy, Interakt, Yalo) mostly built in India and Latin America. In Nigeria, WhatsApp commerce in 2026 is mostly payment rails added to chat (Payaza Chat & Pay, Paystack on Flowcart) and seller tools (Bumpa), not booking. I found no Nigerian WhatsApp-native booking company with public traction.

### Cited Findings
**Global platforms (revenue figures are third-party estimates, not company filings)**
- **Gupshup:** about $361M estimated annual revenue ([Trends.vc](https://trends.vc/opportunities/companies/wati)); Owler lists about $445.5M raised and $100-500M revenue ([Owler](https://www.owler.com/company/gupshup1)).
- **Yalo:** about $14M estimated revenue ([Trends.vc](https://trends.vc/opportunities/companies/wati)); a $50M round led by B Capital in May 2021, $75M raised in total ([Wikipedia](https://en.wikipedia.org/wiki/Yalo_(company))).
- **Wati:** about $9.6M estimated revenue as of July 2026 ([Trends.vc](https://trends.vc/opportunities/companies/wati)). Funding conflicts: $35M per [PitchBook](https://pitchbook.com/profiles/company/181395-37), $8.3M per GetLatka.
- **AiSensy:** about $8.9M estimated 2025 revenue on only about $100K raised (per GetLatka; low reliability) — [GetLatka](https://getlatka.com/companies/aisensy)
- **Interakt:** about $4.5M estimated revenue — [Trends.vc](https://trends.vc/opportunities/companies/wati)
- **Wati pricing** (annual billing): Growth $49, Pro $99 and Business $239 a month. "Additional charges apply for template messages", which follow Meta's per-country fees. AI agents ("Astra") are included in plans. — [Wati pricing](https://www.wati.io/pricing/)
- **Zoko** (Shopify-focused) costs about $49.99-$499.99 a month, with a per-conversation fee on lower tiers; Meta's fees come on top. Sources disagree on Zoko's current prices. — [eesel round-up](https://www.eesel.ai/blog/zoko-pricing), [Zoko pricing](https://www.zoko.io/pricing)
- **Take App** (WhatsApp storefront plus ordering plus payments) is about $50 a month, per its own comparison page (vendor claim). — [Take App vs Zoko](https://www.take.app/alternatives/zoko)

**Nigeria**
- **Payaza Chat & Pay** launched in April 2026. It gives a business a dedicated WhatsApp number with an automated checkout flow, so the customer buys and pays in one chat, and it removes manual checking of transfers. No fees or volumes were published. — [ThisDay](https://www.thisdaylive.com/2026/04/15/payaza-launches-chat-pay-feature-for-instant-whatsapp-payments/), [Hotkiosk explainer](https://hotkiosk.com/news/payaza-whatsapp-payments-nigeria-2026)
- **Paystack on Flowcart:** Paystack is built into Flowcart, a conversational commerce platform, so merchants in Nigeria, Kenya and South Africa run shopping flows "from product discovery to secure payment" inside WhatsApp; merchants connect their own Paystack keys. — [Paystack blog](https://paystack.com/blog/product/paystack-is-now-live-on-flowcart)
- **Other Paystack chat options:** Paystack's own guidance for chat sellers is to share a Payment Page link in WhatsApp chats ([Paystack WhatsApp guide](https://paystack.com/ci/guides/whatsapp)). Saysimple lets agents send Paystack links in WhatsApp ([Saysimple](https://www.saysimple.com/integrations/paystack)).
- **Bumpa** (Nigerian seller software; $4M raised in Oct 2022, led by Base10 — [TechCrunch](https://techcrunch.com/2022/10/19/nigerian-retail-automation-platform-bumpa-raises-4m-led-by-base10-partners)):
  - Its 2022 Meta integration brought Instagram, Facebook and WhatsApp DMs into the app. Instagram was 40% of sales recorded on Bumpa. — [TechPoint](https://techpoint.africa/2022/08/03/bumpa-meta-integration)
  - It entered Kenya in June 2026, promising Meta messaging integration "soon". — [The Star](https://www.the-star.co.ke/business/markets/2026-06-11-nigerian-business-management-platform-bumpa-expands-into-kenyan-market)
  - Take App's comparison says Bumpa starts at about ₦5,000 a month, with WhatsApp on higher tiers (competitor claim). — [Take App](https://www.take.app/alternatives/bumpa)
- **ChatPay** (Lagos) opened a waitlist in July 2026 for WhatsApp banking (transfers, bills, airtime); not live. — [Daily Trust](https://dailytrust.com/three-young-nigerians-launch-chatpay-seek-to-simplify-banking-on-whatsapp/)
- **Smaller AI sales-agent products** (SPEEDFI/Zino, Chat Cash) take orders and payments through Paystack, per their own pages (unverified). — [SPEEDFI](https://speedfi.ng/), [Chat Cash](https://launly.com/products/chat-cash)
- **Banks:** UBA (Leo, via Clickatell) was the first Nigerian bank on WhatsApp in 2018, with transfers, airtime, balance and account opening. Access Bank's 2018 WhatsApp banking had a ₦20,000 cap, Access-to-Access only. — [Techpoint 2018](https://techpoint.africa/2018/09/18/whatsapp-banking-nigeria/), [Clickatell](https://clickatell.com/press-center/clickatell-transact-uba-launch-chat-banking-whatsapp)
- A 2021 study found Nigerian bank chatbots had "mixed results" with customers. — [The Conversation](https://theconversation.com/more-nigerian-banks-are-using-chatbots-to-serve-customers-but-with-mixed-results-164593)

### Inferences
- Most money made around WhatsApp is made by the middleman (BSP/SaaS) charging a monthly fee, while Meta takes the per-message fee. Nobody found here takes a share of each payment, except payment companies (Payaza, Paystack via partners). Tikka's 5% customer fee on deposits sits on the payment layer, which is where Nigerian chat-commerce players are clustering in 2026.
- Many Nigerian 2026 launches are "pay inside WhatsApp" products. Payment links in chat are already common, so they don't set Tikka apart. Tikka's edge would be a calendar, deposits tied to a time slot, and no-show rules.

### Gaps
- No reliable traction numbers (merchants, GMV) for Payaza Chat & Pay, Flowcart or Bumpa's WhatsApp features.
- I didn't search Chowdeck or Jumia using WhatsApp for ordering; one search found nothing on Chowdeck.
- I didn't find Interakt or AiSensy plan prices (INR) on their own pages.
- I didn't find Yalo's latest revenue or pivots (it has moved towards AI sales agents for consumer-goods companies).

## 3. Booking inside WhatsApp: salons and clinics using Flows or bots, deposits, results

### Takeaway
Booking inside WhatsApp works and is sold everywhere by vendors, but published results are mostly vendor case studies. The strongest figures are Meta's own self-reported stories (2.9x-8.2x higher booking conversion than websites) and a Dutch salon software firm (Aimy) claiming 30% more repeat bookings and half the no-shows. In Brazil the common pattern is a chatbot that takes a Pix deposit link before confirming the booking. That is close to Tikka's current deposit flow, except it runs inside the chat rather than on a web page.

### Cited Findings
- **Aimy** (Dutch salon software, via Bird) made WhatsApp a booking and retention channel. It says its salons got 30% more repeat bookings and half as many no-shows (vendor case study; unclear whether this uses Meta Flows). — [Bird customer story](https://bird.com/customers/aimy)
- **Zapis.kz** (Kazakhstan beauty and health booking) used automated WhatsApp confirmations and reports +7% appointment confirmations and +17% B2B partner growth (vendor case study). — [Infobip](https://www.infobip.com/customer/zapis-kz)
- **Consórcio Magalu** (Brazil) moved booking into a Flow and reported "2.9X more conversions from appointment bookings with WhatsApp Flows" among organic visitors. Meta marks such figures as self-reported. — [WhatsApp Business success story](https://business.whatsapp.com/resources/success-stories/consorcio-magalu)
- **Lenovo** reported that customers booking an appointment on WhatsApp converted 8.2x more than on its website over three months (self-reported). — [WhatsApp Business success story](https://business.whatsapp.com/resources/success-stories/lenovo)
- **Apollo 24|7** (India health) keeps bookings entirely within WhatsApp using Flows. — [WhatsApp Business success story](https://business.whatsapp.com/resources/success-stories/apollo-24-7)
- **A Sinch case study** on Flows driving conversion exists. — [Sinch](https://sinch.com/customer-stories/driving-conversion-whatsapp-flows/)
- **Brazilian deposit pattern** (vendor guide):
  - The bot takes the service and time, sends a Pix link (or uses Asaas) before final confirmation, and confirms automatically with a receipt once payment is detected.
  - The rules ("not refunded if cancelled with under 24 hours' notice or no-show") are stated up front.
  - Deposits are recommended for higher-priced services, services needing preparation, and long slots.
  
  [SocialHub](https://www.socialhub.pro/blog/agendamento-pre-pagamento-sinal-whatsapp-pix-no-show/)
- **Clinic guidance:** separate "requested" from "confirmed" bookings so patients don't turn up for unreserved slots. — [SocialHub / SleekFlow PT](https://sleekflow.io/pt-br/blog/agendamento-consulta-whatsapp)
- **Beauty vertical:** SleekFlow and respond.io market WhatsApp automation for reminders, filling slots and rebooking (vendor). — [SleekFlow](https://sleekflow.io/blog/whatsapp-for-beauty), [respond.io](https://respond.io/pt/blog/whatsapp-api-for-beauty-industry)

### Inferences
- **Tikka's rules match common practice:** pass with 24-hour move and no-refund rules, deposit before the booking counts, held vs booked. The Brazilian pattern suggests Tikka could add a WhatsApp entry point (customer messages "Book", gets a Flow or link, pays a Paystack deposit, gets the pass in the chat) without changing the core.
- **Where the lift comes from:** the big conversion multiples come from cutting the jump from Instagram or ads to a website. Click-to-WhatsApp, then a Flow, then a deposit link may beat "link in bio, then web page" for Nigerian customers, but no Nigerian evidence was found.

### Gaps
- No independent (non-vendor) study of no-show reduction from WhatsApp booking.
- No Nigerian salon or clinic case using WhatsApp Flows or a booking bot with deposits.
- No Indonesia or Mexico salon examples found.

## 4. Can a payment be confirmed inside a WhatsApp conversation in Nigeria?

### Takeaway
Yes, indirectly: the customer pays outside the chat through a payment link, card checkout or bank transfer, and the business's system confirms back into the chat. There is no native WhatsApp Pay in Nigeria. Payaza Chat & Pay and Paystack on Flowcart (both April 2026) are the closest "pay without leaving WhatsApp" products, but both still hand off to a payment page or transfer details.

### Cited Findings
- No confirmed Nigeria launch of WhatsApp payments; live markets are India and Brazil. — [AeroChat (vendor)](https://aerochat.ai/blog/whatsapp-pay-for-ecommerce-country-by-country-status), [WABetaInfo](https://wabetainfo.com/whatsapp-may-expand-payments-to-more-countries/)
- Payaza Chat & Pay runs a dedicated WhatsApp number with automated checkout, so the customer "starts and completes the purchase in one chat". The article doesn't explain the technical steps (for example, whether it uses virtual accounts). — [ThisDay](https://www.thisdaylive.com/2026/04/15/payaza-launches-chat-pay-feature-for-instant-whatsapp-payments/)
- Paystack on Flowcart covers everything "from product discovery to secure payment" inside WhatsApp for Nigerian merchants. — [Paystack blog](https://paystack.com/blog/product/paystack-is-now-live-on-flowcart)
- Paystack's standard advice is to share a Payment Page link in WhatsApp chats. — [Paystack guide](https://paystack.com/ci/guides/whatsapp)
- Utility templates (payment receipts, booking confirmations) cost about $0.0067 in Nigeria, or are covered by the 1,000 free service messages if the customer messaged within 24 hours. — [ChatMaxima](https://chatmaxima.com/whatsapp-api-pricing/nigeria/), [Meta pricing](https://developers.facebook.com/docs/whatsapp/pricing)

### Inferences
- **What Tikka can do in chat now:** send a Paystack checkout or pay link in WhatsApp, have Paystack's webhook confirm it, then send the pass and receipt back as a WhatsApp utility or service message. That is technically "confirmed inside the conversation" today.
- **Shortening it further:** Paystack's dedicated virtual accounts (transfer details shown in chat) would remove the link, but I did not verify current Paystack virtual-account terms for this use.

### Gaps
- No technical detail on whether Payaza or Flowcart use virtual accounts, in-chat card entry, or redirect links.
- I did not verify Flutterwave's WhatsApp products.

## 5. Click-to-WhatsApp ads: cost in Nigeria, how small businesses use them, could a platform resell or manage them

### Takeaway
Meta charges only the ad. The chat that follows is free for 72 hours to 7 days (Meta's page now says up to 7 days). There is no reliable public cost-per-conversation figure for Nigeria; the only number found is anecdotal (₦50,000 brought 60-100 "Send Message" clicks, about ₦500-830 each). Paying for ads is a real barrier for Nigerian small businesses: naira prepaid funding exists, but card limits on foreign spend are low. Meta itself is pushing these ads to Nigerian small businesses.

### Cited Findings
- Messages in the free entry point window opened by a Click-to-WhatsApp ad are free (marketing, utility, authentication, service) "for up to 7 days". AI agent messages are excluded. — [Meta pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- A Meta-format 2024 rate card notes "standard pricing applies for Ads that Click to WhatsApp": the conversation is free, the ad itself is not. — [Salesforce-hosted rate card PDF, Dec 2024](https://www.salesforce.com/en-us/wp-content/uploads/sites/4/assets/pdf/whatsApp-chat-messages-whatsApp-Rate_Card_Dec_1_2024_2_3fe9d0.pdf)
- A LinkedIn practitioner post claims ₦50,000 of ad spend produced 60-100 "Send Message" clicks, and that most of those people never bought (single anecdote, low reliability). — [LinkedIn post "Why 80% of WhatsApp Ads Fail in Nigeria"](https://ng.linkedin.com/in/ajiboye-nuraen)
- Nigerian advertisers can fund Meta ad accounts in naira through prepaid billing, or use virtual dollar cards. Banks' international spend caps are commonly $20-100 a month. — [NaijaTechGuide](https://www.naijatechguide.com/?p=148579)
- Meta's September 2026 Nigeria campaign teaches small businesses to use "ads that direct customers to WhatsApp". — [WeAreTech Africa](https://www.wearetech.africa/en/fils-uk/brief/brief-simple/whatsapp-launches-campaign-to-support-small-businesses-in-nigeria)
- Wati and others sell tools to manage Click-to-WhatsApp ad budgets, which shows platforms do build on this. — [Wati blog](https://www.wati.io/en/blog/optimize-click-to-whatsapp-ads-manage-budget/), [SleekFlow](https://sleekflow.io/en-us/blog/click-to-whatsapp-ads)

### Inferences
- **A platform could manage ads:** it could run Click-to-WhatsApp ads for owners, funded in naira, which removes the card barrier. The follow-up booking messages would then be free for days. Margins would depend on markup and on proving bookings came from the ad.
- **Lead quality is the risk:** the anecdote that most clickers never buy fits requiring a deposit, which filters out non-serious leads.
- **Tikka's claim flow** (the customer messages first) already behaves like a free-entry conversation, though only ad-started chats get the multi-day free window.

### Gaps
- No Meta or independent cost-per-conversation or cost-per-message benchmark for Nigeria.
- No Nigerian company found that resells or manages Click-to-WhatsApp ads for small businesses at scale.
- Meta's rules for a platform buying ads on behalf of many businesses (agency or partner status) were not researched.

## 6. Risks: Meta policy changes, account bans, verification delays, Nigeria regulation

### Takeaway
Building on WhatsApp means Meta can change prices quarterly, restrict accounts, or stall verification with little recourse. In late 2026, developers report business verification stuck for weeks and widespread portfolio restrictions for "unauthorized automations". Nigeria's regulator also won a $220M case against Meta over WhatsApp data practices. Tikka's page-claim mode is the right kind of hedge.

### Cited Findings
- **Pricing changes:** Meta changes rates up to four times a year (first day of each quarter). It reversed the free service messages (free from Nov 2024, charged from Oct 2026) and free utility-in-window (free from Jul 2025, charged from Oct 2026) within about two years. — [Meta pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- **Verification stalls:** Meta Community Forum posts from November 2026 report business verification stuck in review since 3 and 10 Nov 2026. This blocks Cloud API phone registration and Tech Provider / App Review, with no Meta fix visible in the threads (anecdotal). — [Forum: stuck since Nov 3](https://communityforums.atmeta.com/questions-and-discussions-26/business-verification-stuck-in-review-since-nov-3-blocks-whatsapp-cloud-api-phone-registration-portfolio-id-412501115852767-182287), [Forum: stuck since Nov 10](https://communityforums.atmeta.com/questions-and-discussions-26/business-verification-stuck-in-review-since-10-nov-2026-portfolio-1439435001086281-blocking-tech-provider-and-app-review-182648)
- **Restrictions:**
  - A Tech Provider reports widespread portfolio restrictions citing "unauthorized automations" it says it didn't trigger. — [Meta developer forum](https://developers.facebook.com/community/threads/891379180714484/)
  - Another developer reports Direct Support auto-closing every escalation. — [Meta developer forum](https://developers.facebook.com/community/threads/1431949575481512/)
  - A restriction on an unrelated account removed a developer's Advanced permission. — [Meta developer forum](https://developers.facebook.com/community/threads/806211104245421/)
- **Official recourse:** restricted accounts can appeal, and a reversed decision restores the account. — [Meta policy enforcement](https://developers.facebook.com/docs/whatsapp/overview/policy-enforcement/)
- **Nigeria regulation:** the FCCPC fined Meta $220M in July 2024 over WhatsApp data practices. The Competition and Consumer Protection Tribunal upheld it in April 2025 and added $35,000 costs. — [FCCPC](https://fccpc.gov.ng/violations-tribunal-upholds-fccpcs-220-million-fine-against-meta-whatsapp/), [TechCabal](https://techcabal.com/2024/07/19/meta-fccpc-fine/)
- **Billing:** if a WhatsApp Business Account has no payment method, service messages beyond the free 1,000 are not delivered. Nigerian rates are billed in USD. — [ChatMaxima](https://chatmaxima.com/whatsapp-api-pricing/nigeria/)

### Inferences
- **Treat WhatsApp as a channel, not the system of record.** Keep the booking pass, deposit and customer record on Tikka's own web pages (as now), so a ban, a stalled verification or a price rise degrades the experience rather than breaking it.
- **Costs move against Tikka:** USD billing plus quarterly price changes expose margins to naira swings. Budget marketing sends (drop alerts) carefully, and lean on owner-sent messages from their own WhatsApp (free), as Tikka already does for review asks and passes.
- **Use Coexistence if it fits:** being able to keep an owner's Business app number while adding API automation lowers the switching risk for owners.

### Gaps
- Typical business verification times for Nigerian companies in 2026 aren't published; only forum anecdotes exist.
- I couldn't confirm whether Meta paid the FCCPC fine or what changed after the April 2025 ruling. I found no evidence of a WhatsApp exit threat.
