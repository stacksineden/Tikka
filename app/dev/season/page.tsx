import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PAGE_STYLES } from "@/lib/page";
import { SeasonFrames } from "./frames";

// DEV ONLY: the season and the countdown to 2027 on all six page styles, side by side, each a real page
// in a phone-sized frame. ?b=<page link> shows a business's own page (nothing is saved or counted).

export default function Page({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Frames searchParams={searchParams} />
    </Suspense>
  );
}

async function Frames({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const { b } = await searchParams;
  return <SeasonFrames slug={b && /^[a-z0-9-]+$/.test(b) ? b : "imole-studio"} styles={PAGE_STYLES.map(({ id, name }) => ({ id, name }))} />;
}
