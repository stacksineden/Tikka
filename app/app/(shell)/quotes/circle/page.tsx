import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CircleScreen } from "@/components/circle/CircleScreen";
import { PlusGate } from "@/components/plus/PlusGate";
import { LoadingGrid } from "@/components/ui/Loading";
import { getCircle } from "@/lib/circle-data";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";

// Your circle (lib/circle.ts): people the owner brings on jobs. Owners only; adding is Tikka Plus.

export const metadata: Metadata = { title: "Your circle" };

async function Circle() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const people = await getCircle(user, b);
  const plus = plusUnlocked(b);
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <Link href="/app/quotes" className="text-label -mb-3 inline-flex min-h-11 items-center text-ink-muted">
        ← Quotes
      </Link>
      {!plus && (
        <PlusGate
          title="Bring your circle, send one price"
          lines={["Add your gele artist, photographer or anyone you trust", "Ask them in one tap and see who's in", "Your customer pays you once, and sees who's coming, not what each person gets"]}
        />
      )}
      {(plus || people.length > 0) && <CircleScreen people={people} canAdd={plus} />}
    </div>
  );
}

export default function CirclePage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Circle />
    </Suspense>
  );
}
