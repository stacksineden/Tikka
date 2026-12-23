import "@/components/business/site.css";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { JobView } from "@/components/circle/JobView";
import { PassedJobView } from "@/components/circle/PassedJobView";
import type { TeamJob } from "@/lib/circle";
import { getBusinessBySlug } from "@/lib/data";
import { type PassedJob, passMoney } from "@/lib/pass-job";

// DEV ONLY: someone's job link when they have their own Tikka business (the demo can't connect a second one).

const base: TeamJob = {
  id: "r", token: "demo-preview-only", name: "Ada", does: "Gele", kobo: 8_000_000, startsAt: "2027-02-13T05:00:00Z", wholeDay: true, minutes: 60, place: "Ikoyi",
  removed: false, job: "waiting", past: false, mine: false, connected: false, canConnect: true, inMoney: false, clashes: 0,
};
const mine = { ...base, mine: true, connected: true, canConnect: false };
const STATES: [string, TeamJob][] = [
  ["Not connected yet", base],
  ["Something else that day", { ...mine, clashes: 1 }],
  ["Booked, on their calendar", { ...mine, answer: "in", job: "booked" }],
  ["Paid", { ...mine, answer: "in", job: "booked", paidAt: "2027-02-14T09:00:00Z" }],
];

// A job passed to someone who has their own Tikka page (lib/pass-job.ts).
const passed: PassedJob = {
  ...passMoney(10_000_000, 3_000_000, 10), id: "p", token: "demo-preview-only", name: "Ada", percent: 10, state: "asked", service: "Soft glam", minutes: 90,
  startsAt: "2027-02-13T09:00:00Z", wholeDay: false, home: true, place: "Lekki", connected: false, canConnect: true, mine: false, onCalendar: false, inMoney: false, clashes: 0,
};
const own = { ...passed, mine: true, connected: true, canConnect: false };
const moved: PassedJob = { ...own, state: "moved", answer: "in", onCalendar: true, place: "12 Sample Street, Lekki", customer: { name: "Bimpe", phone: "2348030000000" } };
const PASSED: [string, PassedJob][] = [
  ["Passed: not connected yet", passed],
  ["Passed: something else at that time", { ...own, clashes: 1 }],
  ["Passed: it's theirs", moved],
  ["Passed: the share was sent", { ...moved, settledAt: "2027-02-14T09:00:00Z" }],
  ["Passed: the customer stayed", { ...own, state: "refused", answer: "in" }],
  ["Passed: called off", { ...own, state: "cancelled" }],
];

async function All() {
  await connection();
  const lead = (await getBusinessBySlug("imole-studio"))?.business;
  if (!lead) return null;
  return [
    ...PASSED.map(([title, job]) => (
      <section key={title}>
        <h2 className="text-label px-4 pt-6 text-center">{title}</h2>
        <PassedJobView job={job} lead={lead} mine="Ada Glam" />
      </section>
    )),
    ...STATES.map(([title, job]) => (
    <section key={title}>
      <h2 className="text-label px-4 pt-6 text-center">{title}</h2>
      <JobView job={job} lead={lead} mine="Ada Gele House" />
    </section>
  )),
  ];
}

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense>
        <All />
      </Suspense>
    </main>
  );
}
