import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ThingsToDo } from "@/components/today/ThingsToDo";
import { jobs } from "@/lib/jobs";

// DEV ONLY: Today's Things to do with a made-up day (Saturday 19 Dec 2026, 10:00), for checking at
// 375px and on desktop without touching the shared database. Done and Undo call the server, which
// won't find these rows.

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      <Suspense>
        <Sample />
      </Suspense>
    </div>
  );
}

async function Sample() {
  await connection();
  const list = jobs({
    now: new Date("2026-12-19T09:00:00Z"),
    businessName: "Glow Studio",
    link: "https://usetikka.com/glowstudio",
    payments: 2,
    owed: [
      { saleId: "s1", phone: "+2348030000001", name: "Bisi Ola", item: "Knotless braids", owedKobo: 600000, at: "2026-12-14T12:00:00Z", linkWaiting: false },
      { saleId: "s2", phone: "+2348030000002", name: "Ngozi", item: "Soft glam makeup", owedKobo: 1500000, at: "2026-12-12T12:00:00Z", linkWaiting: false },
    ],
    tomorrow: [
      { bookingId: "b1", phone: "+2348030000003", name: "Tolu", service: "Bridal trial", startsAt: "2026-12-20T09:00:00Z", token: "sampletoken0001", leftKobo: 2000000 },
      { bookingId: "b2", phone: "+2348030000004", name: "Sade", service: "Lash fill", startsAt: "2026-12-20T13:30:00Z", leftKobo: 0 },
    ],
    tikkas: [{ key: "k1", phone: "+2348030000005", name: "Ada", reward: "Free hair wash" }],
    followUps: [
      { phone: "+2348030000008", clientKey: null, name: "Chioma", kind: "started", ref: "st1", why: "Wanted Gel X nails · Tue 22 Dec at 11:00am", message: "Hi Chioma, it's Glow Studio. I saw you wanted to book Gel X nails for Tue 22 Dec at 11:00am but didn't finish. Do you still want to come in? I can book you in. Or pick a time here: https://usetikka.com/glowstudio", also: [] },
      { phone: "+2348030000006", clientKey: "k6", name: "Kemi Ade", kind: "due", ref: "2026-11-01", why: "Due back · knotless braids 7 weeks ago", message: "Hi Kemi! It's Glow Studio. It's been 7 weeks since your knotless braids. Shall I book you in? Or pick a time here: https://usetikka.com/glowstudio", also: [] },
      { phone: "+2348030000007", clientKey: "k7", name: "Ife", kind: "review", ref: "b9", why: "Came in Thursday · soft glam", message: "Hi Ife! It's Glow Studio. Thank you for coming in, how did you find it?", also: [] },
    ],
    tomorrowCount: 2,
    canBook: true,
    marks: [],
  });
  return (
    <>
      <ThingsToDo jobs={list} />
      <h2 className="text-label">Without Tikka Plus</h2>
      <ThingsToDo jobs={list} plus={false} />
    </>
  );
}
