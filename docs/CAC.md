# Registering Tikka Limited (CAC)

Written 15 Dec 2026. **This is the priority now.** It unblocks the Paystack Registered upgrade (no ₦8,000,000 Starter limit), Meta business verification (Tikka's own WhatsApp number, then Spark: docs/SPARK.md), and the registered address in the privacy policy and terms.

## Which type: Private Limited Company (Ltd)

| Type | What it is | For Tikka? |
|---|---|---|
| Business Name (BN number) | A trading name for a sole trader or partners; the owner is personally liable | No |
| **Private Limited Company (RC number)** | A separate legal company with directors and shareholders | **Yes** |
| Incorporated Trustees (IT number) | NGOs, churches, associations | No |

Why Ltd:
- The terms and privacy policy already say **"Tikka Limited (registration in progress)"** (`app/(site)/terms/page.tsx`, `app/(site)/privacy/page.tsx`), and the lawyer cleared that wording.
- Tikka handles other people's money (deposits, payment links) and customers' data. A company keeps that risk off the founder personally.
- Meta's verification and Tech Provider registration are built for incorporated companies. Whether Meta accepts a Nigerian Business Name certificate is unconfirmed.
- Paystack Registered accepts both types, but the company's bank account name must match the certificate exactly.
- Partners, investors and banks expect a Ltd.

## Cost (2026; confirm on the CAC portal or with the agent)

| Item | Cost |
|---|---|
| Name reservation | ₦1,000 + ₦200 CAC service charge (since 1 Apr 2026) |
| Registration | ₦10,000 per ₦1,000,000 of share capital. **₦1,000,000 is enough.** |
| Stamp duty on the share capital | A small percentage; ask the agent for the current rate |
| Agent or lawyer (optional, common) | ₦40,000 to ₦150,000+ |
| **Total** | **About ₦60,000 to ₦170,000** |

CAC changed its fees in May 2025; older guides quote old prices. A Business Name would be about ₦21,700 in CAC fees.

## Steps

1. [ ] **Reserve the name:** "Tikka Limited", with a second choice ready (e.g. "Tikka Technologies Limited"). If the name changes, the terms, privacy policy, Paystack and Meta must all use the new one, so tell Claude the exact registered name.
2. [ ] **Decide the directors and shareholders.** Paystack asks for details of at least two directors (ID, BVN).
3. [ ] **Register the Ltd** with ₦1,000,000 share capital. Keep the certificate, status report, memorandum and articles, and the director details (CAC 7).
4. [ ] **Corporate bank account** in the exact registered name.
5. [ ] **Paystack: upgrade to Registered** (RC number, status report, directors). Afterwards set `PAYSTACK_COLLECTION_LIMIT_NAIRA=0` (CLAUDE.md, pilot controls).
6. [ ] **Meta Business portfolio** in the registered name: verify the usetikka.com domain, use an @usetikka.com email, and submit **classic business verification** with the certificate plus a document with the same name and an address or phone (bank statement or utility bill). Meta doesn't accept self-filed documents without an official seal.
7. [ ] **Put the registered address** into the privacy policy and terms in place of "registration in progress" (`scripts/check-legal.ts` and `LEGAL_PLACEHOLDER`).
8. [ ] **Ask an accountant:** tax registration and whether Tikka Limited must charge VAT on Tikka Plus (the small-company rules changed in 2026).
9. [ ] Then: Tikka's own WhatsApp number goes live (page-claim mode can end), and Tech Provider registration for Spark can start (docs/SPARK.md §8).

## Making Meta's verification go through the first time

Most rejections are avoidable mismatches. Meta reviewers don't explain a rejection, and you get about 3 tries. Vendor guides say Nigerian companies usually wait 1–10 business days.

- [ ] **The exact registered name everywhere:** CAC certificate, bank account, Meta Business settings ("legal business name") and the website footer. "Tikka Ltd" and "Tikka Limited" count as different names.
- [ ] **usetikka.com shows the company:** "Tikka Limited", the registered address, a phone number, hello@usetikka.com and the logo in the footer (Claude adds this once the name and address are known). The domain is verified in Meta Business settings.
- [ ] **Documents (all come from the registration itself):** the certificate of incorporation, the CAC status report (it shows the registered address), and the TIN that comes with registration. If Meta still asks for proof of address or phone, the new corporate account's statement works: banks print one on request soon after the account opens, even with one transaction. A utility bill in the company's name isn't needed. Everything must show the same name and the address written the same way. Clear, uncropped scans; no personal IDs as company proof.
- [ ] **Sign in with an @usetikka.com email** and a phone number that answers.
- [ ] Tikka's Facebook Page is linked to the business portfolio.

## Tech Provider app review (after verification)

Tikka needs Advanced access to `whatsapp_business_management` and `whatsapp_business_messaging`. Each permission needs its own short screen recording of Tikka's owner-facing screens using it, plus a written description; a recording without a description, or one showing several permissions at once, is rejected. Before approval, a test user with a role on the app can record the Embedded Signup flow. Claude prepares the demo screens and descriptions; the founder records and submits. A first rejection is common and fixable by resubmitting.

**Risk nobody controls:** Meta changes its rules for Tech Providers and coexistence (a 2026 developer forum thread reports new restrictions on coexistence for Tech Providers). Check the current rules again just before starting; Spark's Stage 1 doesn't depend on Meta at all.

## Getting help, cheaply

- **CAC:** an accredited agent is worth paying (₦40,000–₦150,000). Companies are normally filed through one, and mistakes here spread to everything else.
- **Meta verification:** do it yourself with the checklist above; it's a form and some uploads. Pay someone only if it's rejected twice, for a fixed fee.
- **Never give anyone your Facebook password or admin rights** to Tikka's Meta business. If you hire help, add them as a partner or employee with only the access they need, and remove them afterwards. Fiverr-style "fix your Meta rejection" offers are a common route to losing an account.

## Sources (checked 15 Dec 2026)

**CAC fees**
- [Owoode](https://owoode.com/guides/cac-registration-cost-nigeria)
- [Docufy](https://docufy.ng/guides/cost-of-registering-a-company-cac)
- [CACRegister](https://cacregister.com.ng/blog/cac-registration-fees-official)
- [PressOne](https://pressone.africa/blog/cac-business-name-registration/)

**Paystack**
- [compliance for Nigeria](https://support.paystack.com/en/articles/2123970)
- [Registered Business](https://support2.paystack.com/hc/en-us/articles/360009972759-What-are-the-requirements-for-using-Paystack-as-a-Registered-Business)

**Meta verification**
- [Wati: documents by country](https://support.wati.io/en/articles/11463208-meta-business-verification-required-documents-by-country)
- [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification.md)
- [Wati: why verification fails](https://support.wati.io/en/articles/11463209-why-can-t-my-business-be-verified-by-meta)
- [ChakraHQ: rejection reasons](https://chakrahq.com/article/meta-business-verification-rejected-reasons)
- [ChatDaddy: Nigeria setup guide](https://chatdaddy.tech/blog/whatsapp-business-api-nigeria-setup)

**Tech Provider app review**
- [Meta: App Review](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/app-review)
- [Meta forum: coexistence restrictions](https://developers.facebook.com/community/threads/891379180714484/)
