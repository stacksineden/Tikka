import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/site/LegalPage";

// PRD C1. Cleared by Tikka's lawyer on 10 Nov 2026 (including rewards that differ from Tikka to
// Tikka), to be updated as Tikka grows. Tikka Plus's wording of 22 Dec 2026 (unlimited drops, the Tikka
// Plus guarantee) went live first and was sent for review after (docs/LEGAL_DRAFT_PLUS_2027.md); the
// refund and liability wording is interim. scripts/check-legal.ts refuses a production build if a
// blank or the placeholder marker comes back.
const DRAFT = false;
const UPDATED = "22 December 2026";
const CONTACT = "hello@usetikka.com";

export const metadata: Metadata = {
  title: "Terms",
  description: "The rules for claiming and using Tikkas, and for businesses that run drops on Tikka.",
};

const sections: LegalSection[] = [
  {
    id: "about",
    title: "About these terms",
    body: (
      <p>
        These terms are an agreement between you and Tikka Limited (registration in progress) (&ldquo;Tikka&rdquo;). By claiming a Tikka or creating a business
        account, you agree to them. Part A is for everyone who claims Tikkas; part B is for businesses. Our{" "}
        <Link href="/privacy" className="text-brand underline">privacy policy</Link> explains what happens to your details.
      </p>
    ),
  },
  {
    id: "claiming",
    title: "A. Claiming a Tikka",
    body: (
      <ul>
        <li>Claiming a Tikka is free. You never have to buy anything to claim one.</li>
        <li>Every Tikka holds something. Which reward you get is set when you claim, and it can&apos;t be swapped.</li>
        <li>You can claim one Tikka per WhatsApp number from each drop. Claiming again sends you the same Tikka.</li>
        <li>Some drops are only for new customers, or for one claim in a set number of days. The drop page says so.</li>
        <li>Your Tikka lasts until the date on it. After that date, the business doesn&apos;t have to accept it.</li>
      </ul>
    ),
  },
  {
    id: "using",
    title: "A. Using your Tikka",
    body: (
      <ul>
        <li>Show your code at the business. Each Tikka can be used once.</li>
        <li>Treat your code like cash: anyone who shows it can use it. Tikka&apos;s share picture never shows the code, so share that instead.</li>
        <li>The reward comes from the business, not from Tikka. The business decides any conditions shown on the Tikka, such as a minimum spend or which days it works.</li>
        <li>If a business won&apos;t honour a valid Tikka, tell us at {CONTACT} and we&apos;ll take it up with them.</li>
        <li>Rewards have no cash value and can&apos;t be sold or exchanged for money.</li>
      </ul>
    ),
  },
  {
    id: "reviews",
    title: "A. Reviews",
    body: (
      <p>
        You can review a business once for each Tikka you used, within 30 days of using it. Reviews must be honest and about your own visit. Businesses can&apos;t
        edit or delete reviews; they can report one, and Tikka may hide a review that is abusive, false or shares someone&apos;s private details.
      </p>
    ),
  },
  {
    id: "paying-a-business",
    title: "A. Paying a business through Tikka",
    body: (
      <ul>
        <li>
          If the business takes bank transfers, you send the money straight to the business&apos;s own bank account, shown with its name from the bank. Tikka
          doesn&apos;t receive or hold it and charges no fee on it. The business checks its bank and confirms it arrived; your booking or payment link is marked paid
          then. Send exactly the amount shown, to that account only.
        </li>
        <li>
          When you pay a business by card through Tikka (a booking deposit or a payment link), Tikka charges a service fee of 3% of the payment, at least ₦200 and
          never more than ₦2,500. The business chooses whether you pay it on top of its amount or it comes out of its amount. If you pay it, you see the fee and the
          total before you pay.
        </li>
        <li>The business gets its amount, less the service fee if it chose to pay it, through Paystack. Tikka never holds the business&apos;s money.</li>
        <li>
          The service fee isn&apos;t refunded, including when a business refunds you. Anything about the service itself, including refunds, is between you and the
          business.
        </li>
      </ul>
    ),
  },
  {
    id: "business-account",
    title: "B. Business accounts",
    body: (
      <ul>
        <li>You must be allowed to act for the business and give true details about it.</li>
        <li>You&apos;re responsible for your account and for the staff you invite. Staff can check and accept codes; they can&apos;t see customers&apos; numbers.</li>
        <li>Your free business page and your listing on the marketplace must describe your real business.</li>
      </ul>
    ),
  },
  {
    id: "drops",
    title: "B. Running drops",
    body: (
      <ul>
        <li>You must honour every Tikka you give out, on the terms shown on it, until its date.</li>
        <li>Rewards must be real and lawful, and you must be able to provide them. No alcohol, tobacco or anything else age-restricted.</li>
        <li>Tikka decides which Tikka each person gets, fairly and at random from the mix you set. You can&apos;t pick who gets which reward.</li>
        <li>Drops last up to 30 days. You can add Tikkas, extend, or end a drop early; Tikkas already claimed stay valid until their date.</li>
      </ul>
    ),
  },
  {
    id: "customers",
    title: "B. Your customers' details",
    body: (
      <ul>
        <li>You may use the details of people who claimed your Tikkas to serve them and follow up on WhatsApp.</li>
        <li>Only send news about future drops to people who ticked &ldquo;Send me future drops&rdquo;, and stop when anyone asks you to.</li>
        <li>Don&apos;t sell or share customers&apos; details, and don&apos;t add them to other lists.</li>
        <li>You&apos;re responsible for following the Nigeria Data Protection Act for the details you keep and use.</li>
      </ul>
    ),
  },
  {
    id: "paying",
    title: "B. Plans, setup and drops",
    body: (
      <ul>
        <li>
          Tikka has three plans: Free, Tikka Plus (₦10,000 for 30 days) and Tikka Pro (₦25,000 for 30 days, or ₦65,000 for 90 days). Tikka Plus and Tikka Pro each hold a set amount
          of space for the photos and videos you send customers (50 GB and 200 GB), and every plan has a set number of staff, shown on the pricing page. When you reach a
          limit you can&apos;t add more, but nothing you already have stops working.
        </li>
        <li>
          Tikka Pro has everything in Tikka Plus. If you buy Tikka Pro while you have Tikka Plus, Tikka Pro starts straight away and the Tikka Plus days you have
          left follow it. In these terms, what we say about Tikka Plus applies to Tikka Pro too.
        </li>
        <li>
          Drops come with Tikka Plus. While Tikka Plus lasts you can run as many drops as you like, one live at a
          time and one scheduled to start after it. Prices are shown before you pay, in naira (₦). Tikka Plus never renews by itself. When it ends, a drop already
          live runs to its end date, and new drops wait until you have Tikka Plus again.
        </li>
        <li>
          What&apos;s in Tikka Plus is listed on the Tikka Plus page and can change as Tikka grows. If we take something out of Tikka Plus while you have it, it stays
          until the days you paid for end.
        </li>
        <li>
          These prices apply from 4 January 2027. If you had Tikka Plus on that day, you have Tikka Pro for the days you paid for; your next purchase is at the
          price shown when you buy.
        </li>
        <li>
          Setup by Tikka: for ₦25,000, paid once, Tikka sets up your business on Tikka for you from the details you send (your prices, photos, hours, past
          customers, ID and bank details), and gives you 30 days of Tikka Plus from the day it&apos;s live. We aim to finish within 2 working days of receiving
          everything. You check what we set up and remain responsible for your prices, rules and details. Once we&apos;ve started work, the setup isn&apos;t
          refunded.
        </li>
        <li>
          Your own web address (like yourbusiness.com) comes with 3 months of Tikka Pro. We set it up by hand; you pay for the address itself if it costs money to
          register. Your usetikka.com link keeps working.
        </li>
        <li>
          The gallery: Tikka Plus holds up to 50 GB and Tikka Pro up to 200 GB of the photos and videos you make for your customers. Only upload work you&apos;re
          allowed to keep and share. A link you send works for 14 days; your copies stay in your gallery until you delete them. If your plan ends, you
          can&apos;t add or send files, but you can open and save them for 30 days. We warn you at least four times in that time, on your phone or in Tikka. If you
          haven&apos;t renewed after 30 days, the files are deleted for good and we can&apos;t get them back. Links sent before the gallery opened keep the old
          rule: those files are deleted when the link ends.
        </li>
        <li>Payments go through Paystack.</li>
        <li>Single drops and season packs aren&apos;t sold any more, including to founding members. Drops and packs already paid for still work.</li>
        <li>
          The Tikka Plus guarantee: if Tikka Plus doesn&apos;t bring in or save you ₦25,000 in your first month, message us within 14 days of that month ending
          and we&apos;ll look at it with you. If it didn&apos;t, your next month is free. It applies once per business, to your first paid month, and we decide from
          what&apos;s recorded in Tikka (bookings, payments, drops, loyalty rewards and follow-ups) and what you show us. The drop guarantee (a free next drop
          when a drop brought fewer than 5 customers) ended on 22 December 2026, when drops became unlimited with Tikka Plus.
        </li>
        <li>Refunds: if you paid for a drop and never published it, ask us within 7 days of paying and we&apos;ll refund it. Once a drop is published, it isn&apos;t refunded, including if you end it early.</li>
      </ul>
    ),
  },
  {
    id: "customer-payments",
    title: "B. Taking payments from customers",
    body: (
      <ul>
        <li>
          Bank transfers: your customers pay deposits and payment links straight into your own bank account. Tikka doesn&apos;t receive, hold or refund them and
          charges no fee on them. Confirm each one on Tikka only after you see it in your bank balance (not from an SMS or a screenshot). Keep your account details
          on Tikka correct: customers pay the account Tikka shows.
        </li>
        <li>
          Tikka&apos;s service fee on every card payment your customers make through Tikka (deposits and payment links) is 3% of the payment, at least ₦200 and never
          more than ₦2,500. Paystack&apos;s fee comes out of Tikka&apos;s fee. You choose in Get paid whether your customer pays it on top or it comes out of the
          payment; until you choose, it comes out of the payment. A payment link or booking keeps the choice that applied when it was made.
        </li>
        <li>Payments made before 4 December 2026, or from links and bookings made before then, follow the old fee: 1% from you, never more than ₦8,000 a month.</li>
        <li>Payments from links and bookings made between 4 December 2026 and 5 December 2026, when this fee started, follow the fee then: 5% paid by the customer on top.</li>
        <li>If you refund a customer, you refund what they paid for your service. Tikka&apos;s service fee isn&apos;t refunded, whoever paid it.</li>
      </ul>
    ),
  },
  {
    id: "rules",
    title: "Rules for everyone",
    body: (
      <ul>
        <li>Don&apos;t use Tikka to mislead people, to break the law, or to send spam.</li>
        <li>
          Businesses that take payments from customers through Tikka also follow our{" "}
          <Link href="/acceptable-use" className="text-brand underline">acceptable use policy</Link>.
        </li>
        <li>Don&apos;t try to claim more than your share, for example with numbers that aren&apos;t yours, or interfere with how Tikka works.</li>
        <li>Tikka may hide a drop or review, or suspend an account, that breaks these terms. We&apos;ll tell businesses why, unless the law stops us.</li>
      </ul>
    ),
  },
  {
    id: "liability",
    title: "Our responsibility",
    body: (
      <p>
        Tikka provides the platform; each business provides its own rewards and service and is responsible for them. We work to keep Tikka running, but we can&apos;t
        promise it will never be interrupted. As far as the law allows, Tikka&apos;s total liability to a business is limited to what that business paid Tikka in the 12 months before the claim, and Tikka isn&apos;t liable for lost profits or other indirect losses. Nothing in these terms limits any right you have under Nigerian law that can&apos;t be limited.
      </p>
    ),
  },
  {
    id: "law",
    title: "Changes, law and contact",
    body: (
      <>
        <p>We may update these terms; if a change matters, we&apos;ll update the date at the top and tell businesses by email before it applies.</p>
        <p>These terms are governed by the laws of the Federal Republic of Nigeria. Questions: {CONTACT}.</p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms"
      updated={UPDATED}
      draft={DRAFT}
      intro={<p>The rules for claiming and using Tikkas, and for businesses that run drops on Tikka, in plain words.</p>}
      sections={sections}
      other={{ href: "/privacy", label: "privacy policy" }}
    />
  );
}
