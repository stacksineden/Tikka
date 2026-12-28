import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MoneyView } from "@/components/money/MoneyScreen";
import { depositsOf, owedList, type Ledger } from "@/lib/ledger";
import { weekRecap } from "@/lib/week-recap";
import { isPeriod, moneyReport, periodRange } from "@/lib/money-report";

// DEV ONLY: the Money screen with a sample week (Maril kay's, 14–18 Dec 2026, made-up names for the
// rest), for checking at 375px and on desktop without touching the shared database. Buttons that
// call the server won't find these rows. ?p=week|month|last-month

export default function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
      <Suspense>
        <Sample searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Sample({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await connection();
  const { p } = await searchParams;
  const period = isPeriod(p) ? p : "week";
  const now = new Date("2026-12-18T12:00:00Z");
  const ledger: Ledger = {
    sales: [
      { id: "s1", at: "2026-12-17T14:48:00Z", name: "Tofunmi", item: "Soft glam makeup, gele tying", totalKobo: 8_100_000, payments: [
        { at: "2026-12-17T14:48:00Z", kobo: 3_200_000, method: "transfer" },
        { at: "2026-12-17T14:49:00Z", kobo: 2_600_000, method: "transfer" },
        { at: "2026-12-17T18:03:00Z", kobo: 2_300_000, method: "transfer" },
      ] },
      { id: "s2", at: "2026-12-11T14:25:00Z", name: "Diadem", item: "Makeup + photoshoot", totalKobo: 4_100_000, payments: [{ at: "2026-12-11T14:25:00Z", kobo: 4_100_000, method: "transfer" }] },
      { id: "s3", at: "2026-12-07T11:49:00Z", name: "Debbie", item: "Soft glam makeup", totalKobo: 1_000_000, payments: [{ at: "2026-12-07T11:49:00Z", kobo: 1_000_000, method: "transfer" }] },
      { id: "s4", at: "2026-12-16T10:00:00Z", name: "Ayomide", item: "Soft glam makeup", totalKobo: 2_520_000, payments: [{ at: "2026-12-16T10:00:00Z", kobo: 1_000_000, method: "cash" }] },
      { id: "s5", at: "2026-11-21T10:00:00Z", name: "Ife", item: "Bridal makeup", totalKobo: 5_800_000, payments: [{ at: "2026-11-21T10:00:00Z", kobo: 5_800_000, method: "transfer" }] },
    ],
    expenses: [
      { id: "e0", at: "2026-12-11T14:36:00Z", kind: "Light / fuel", kobo: 500_000 },
      { id: "e01", at: "2026-12-12T17:10:00Z", kind: "Transport", kobo: 500_000 },
      { id: "e1", at: "2026-12-14T19:34:00Z", kind: "Light / fuel", kobo: 350_000 },
      { id: "e2", at: "2026-12-16T22:38:00Z", kind: "Transport", kobo: 1_200_000 },
      { id: "e3", at: "2026-12-18T10:55:00Z", kind: "Transport", kobo: 2_400_000 },
      { id: "e4", at: "2026-11-20T10:55:00Z", kind: "Products", kobo: 1_800_000 },
    ],
    regular: [{ id: "r1", kind: "Data", kobo: 500_000, every: "week", from: "2026-12-01T10:00:00Z" }],
  };
  const deposits = depositsOf([
    { depositPaidKobo: 1_800_000, depositPaidAt: "2026-12-14T20:53:00Z", depositMethod: "pay_link", createdAt: "x", firstName: "Tofunmi", service: "Soft glam makeup" },
    { depositPaidKobo: 1_000_000, depositPaidAt: "2026-12-15T16:38:00Z", depositMethod: "pay_link", createdAt: "x", firstName: "Rachael", service: "Soft glam makeup" },
    { depositPaidKobo: 700_000, depositPaidAt: "2026-12-16T20:56:00Z", depositMethod: "transfer", createdAt: "x", firstName: "Aisha", service: "Photo editing" },
    { depositPaidKobo: 2_500_000, depositPaidAt: "2026-12-10T19:46:00Z", depositMethod: "transfer", createdAt: "x", firstName: "Ella", service: "Soft glam makeup" },
    { depositPaidKobo: 2_000_000, depositPaidAt: "2026-11-23T10:00:00Z", depositMethod: "transfer", createdAt: "x", firstName: "Debbie", service: "Soft glam makeup" },
  ]);
  const r = moneyReport(ledger, deposits, periodRange(period, now));
  return (
    <MoneyView
      r={r}
      period={period}
      today="2026-12-18"
      owed={owedList(ledger)}
      regular={ledger.regular}
      week={weekRecap(ledger, deposits, now)}
      links={[]}
      limit={{ ready: true, maxKobo: 50_000_000 }}
      businessName="Maril kay"
      unpaid={0}
      real={false}
      href="/dev/money"
    />
  );
}
