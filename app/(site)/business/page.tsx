import type { Metadata } from "next";
import { BUSINESS_DESCRIPTION, BUSINESS_TITLE, BusinessLanding } from "@/components/landing/BusinessLanding";

// usetikka.com/business: exactly the same page as usetikka.com (flyers already print this address).
// Search engines are told it's one page.

export const metadata: Metadata = {
  title: { absolute: BUSINESS_TITLE },
  description: BUSINESS_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: BUSINESS_TITLE, description: BUSINESS_DESCRIPTION, siteName: "Tikka", type: "website" },
  twitter: { card: "summary_large_image", title: BUSINESS_TITLE, description: BUSINESS_DESCRIPTION },
};

export default function ForBusinessesPage() {
  return <BusinessLanding />;
}
