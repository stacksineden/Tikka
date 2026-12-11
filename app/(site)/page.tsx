import type { Metadata } from "next";
import { BUSINESS_DESCRIPTION, BUSINESS_TITLE, BusinessLanding } from "@/components/landing/BusinessLanding";
import { organizationJsonLd } from "@/lib/seo";

// usetikka.com: the business page (docs/PLAN_DEC_2026.md, Step 2b). The customer search is at /find;
// /business shows the same page.

export const metadata: Metadata = {
  title: { absolute: BUSINESS_TITLE },
  description: BUSINESS_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: BUSINESS_TITLE, description: BUSINESS_DESCRIPTION, siteName: "Tikka", type: "website" },
  twitter: { card: "summary_large_image", title: BUSINESS_TITLE, description: BUSINESS_DESCRIPTION },
};

export default function HomePage() {
  return (
    <>
      {/* Tells Google who Tikka is (lib/seo.ts). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd()).replace(/</g, "\\u003c") }} />
      <BusinessLanding />
    </>
  );
}
