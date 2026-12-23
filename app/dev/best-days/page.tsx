import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BestDaysView } from "@/components/best-days/BestDaysView";
import { bestDays } from "@/lib/best-days";
import type { Client, ClientVisit } from "@/lib/clients";

// DEV ONLY: best days with 8 made-up weeks (?same=1 no day stands out, ?money=no nothing recorded, ?empty=1 not enough yet).

type Params = Promise<{ same?: string; money?: string; empty?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6">
      <h1 className="text-heading">Best days</h1>
      <Suspense>
        <Sample searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Sample({ searchParams }: { searchParams: Params }) {
  await connection();
  const { same, money, empty } = await searchParams;
  const now = new Date("2026-12-23T12:00:00Z");
  const services = [
    { title: "Knotless braids", minutes: 300, kobo: 3_500_000 },
    { title: "Gel nails with tips and nail art", minutes: 75, kobo: 1_500_000 },
    { title: "Soft glam", minutes: 90, kobo: 3_000_000 },
  ];
  const history: ClientVisit[] = [];
  for (let d = 1; d <= (empty ? 9 : 58); d++) {
    const day = new Date(now.getTime() - d * 86_400_000);
    const n = same ? 1 : [0, 1, d % 3 ? 0 : 1, 1, 2, 3, 4][day.getUTCDay()];
    for (let i = 0; i < n; i++) {
      const s = services[(d + i) % 3];
      day.setUTCHours(8 + i * 2);
      history.push({ at: day.toISOString(), kind: "booking", title: s.title, minutes: s.minutes, paidKobo: money === "no" ? 0 : same ? 1_000_000 : s.kobo, owedKobo: 0, settled: true, status: "came", methods: ["cash"] });
    }
  }
  const hours = { weekdays: { open: true, from: "09:00", to: "18:00" }, saturday: { open: true, from: "09:00", to: "18:00" }, sunday: { open: false, from: "", to: "" } };
  return <BestDaysView x={bestDays([{ key: "c", name: "Customer", history }] as unknown as Client[], hours, now)} spark="Ada" />;
}
