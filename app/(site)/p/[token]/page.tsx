import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PartnerView } from "@/components/partners/PartnerView";
import { LoadingGrid } from "@/components/ui/Loading";
import { dbPartnerPage } from "@/lib/partners-db";
import { dbPlusPrices } from "@/lib/plus-db";

// A partner's own page (/p/[token], 11 Dec 2026; supabase/migrations/20261231330000_partner_page.sql):
// what's in it for them, their link and code, every business that joined through them with what it has
// earned them, and what Tikka has paid. Sent to them from Tikka's WhatsApp; no sign-in, never a phone
// number, not indexed. The money terms are in their agreement; this page shows the same two rules.

export const metadata: Metadata = { title: "Your partner page", robots: { index: false, follow: false } };

/** Tikka's WhatsApp, for partners' questions (NEXT_PUBLIC_TIKKA_WHATSAPP), or none. */
function tikkaWhatsApp(first: string): string | null {
  const n = (process.env.NEXT_PUBLIC_TIKKA_WHATSAPP ?? "").replace(/\D/g, "");
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(`Hi Samuel, it's ${first}, a Tikka partner.`)}` : null;
}

async function Partner({ params }: { params: PageProps<"/p/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const [p, prices] = await Promise.all([dbPartnerPage(token), dbPlusPrices().catch(() => null)]);
  if (!p) notFound();
  return <PartnerView p={p} monthKobo={prices?.monthKobo ?? 1_000_000} proKobo={prices?.proKobo ?? null} quarterKobo={prices?.quarterKobo ?? null} help={tikkaWhatsApp(p.name.split(/\s+/)[0])} />;
}

export default function PartnerPage(props: PageProps<"/p/[token]">) {
  return (
    <Suspense fallback={<LoadingGrid tiles={0} className="mx-auto max-w-xl px-4 py-6" />}>
      <Partner params={props.params} />
    </Suspense>
  );
}
