import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CheckPayments } from "@/components/transfers/CheckPayments";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBusiness, isDbId } from "@/lib/data";
import { dateBlock } from "@/lib/bookings";
import { getOwnerUser } from "@/lib/session";
import { dbPartPaidTransfers, dbUnsentTransfers, dbWaitingTransfers } from "@/lib/transfers-db";
import { untilWords } from "@/lib/transfers";
import { dbBookings } from "@/lib/bookings-db";
import { phoneKey } from "@/lib/clients";
import { nextVisitDay } from "@/lib/next-visit";

// Check these payments (docs/DIRECT_TRANSFERS.md): the transfer alert and Today's card open it.
// Owners only: it holds customers' numbers (rule 4).

export const metadata: Metadata = { title: "Check payments" };

async function Check() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const [rows, unsent, parts] = isDbId(b.id) ? await Promise.all([dbWaitingTransfers(b.id), dbUnsentTransfers(b.id), dbPartPaidTransfers(b.id)]) : [[], [], []];
  // After Got it on a payment link: "Book {name}'s next visit", unless they already have one booked.
  const now = new Date();
  const ahead = [...rows, ...unsent].some((r) => r.kind === "link") && isDbId(b.id) ? await dbBookings(b.id, now, new Date(now.getTime() + 400 * 86_400_000)).catch(() => []) : [];
  const booked = new Set(ahead.filter((x) => x.status === "booked" || x.status === "held").map((x) => phoneKey(x.phone)).filter(Boolean));
  const nextFor = (r: { kind: "booking" | "link"; phone: string | null; for: string | null }) => {
    const key = r.kind === "link" ? phoneKey(r.phone ?? undefined) : null;
    const day = key && !booked.has(key) ? nextVisitDay(now, r.for ?? undefined, b.category) : null;
    return key && day ? `/app/bookings?for=${encodeURIComponent(key)}&on=${day}` : undefined;
  };
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <div>
        <h1 className="text-heading">Check payments</h1>
        <p className="text-body mt-1 text-ink-muted">Transfers to you that are waiting for your answer. Confirm each one from your bank app so they know they&apos;re booked or paid.</p>
      </div>
      <CheckPayments
        businessName={b.name}
        rows={rows.map((r) => {
          if (!r.startsAt) return { ...r, next: nextFor(r) };
          const d = dateBlock(r.startsAt);
          return { ...r, when: `${d.weekday} ${d.day} ${d.month}, ${d.time}` };
        })}
        parts={parts.map((r) => {
          const d = dateBlock(r.startsAt);
          return { ...r, when: `${d.weekday} ${d.day} ${d.month}, ${d.time}`, untilLabel: r.until ? untilWords(r.until, now) : null };
        })}
        unsent={unsent.map((r) => {
          if (!r.startsAt) return { ...r, next: nextFor(r) };
          const d = dateBlock(r.startsAt);
          return { ...r, when: `${d.weekday} ${d.day} ${d.month}, ${d.time}` };
        })}
      />
    </div>
  );
}

export default function CheckPaymentsPage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Check />
    </Suspense>
  );
}
