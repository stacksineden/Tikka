"use client";

import { useState } from "react";
import { DepositStep, type DepositStepProps } from "@/components/business/DepositStep";

const base: Omit<DepositStepProps, "accepted" | "onAccept"> = {
  business: "Glow Studio", service: "Creative glam", about: "Editorial makeup with gold leaf and lashes. Come with a clean face.",
  rules: ["Come on time. After 20 minutes your time may go to someone else.", "Move your booking at least 24 hours before."],
  idChecked: true, when: "Wednesday 30 December, 9:00am", where: "14 Admiralty Way, Lekki Phase 1, Lagos",
  lines: [{ label: "Creative glam", naira: 35000 }], total: 35000, agreeTravel: false, rest: 24500, day: "at your appointment",
  payNow: 10500, fee: 0, allNow: false, notice: null, payAll: null, how: "transfer",
};
const CASES: [string, Partial<DepositStepProps>][] = [
  ["Bank transfer", { payAll: { on: false, amount: 35000, set: () => undefined } }],
  ["Card, with a fee, extras and travel", { how: "paystack", fee: 315, payNow: 13815, rest: 31500, total: 45000, lines: [{ label: "Creative glam", naira: 35000 }, { label: "Lashes", naira: 5000 }, { label: "Travel to Ikeja", naira: 5000 }], person: "Tola", where: "12 Allen Avenue, Ikeja" }],
  ["Missed before, pays in full", { allNow: true, rest: 0, payNow: 35000, notice: "You've missed bookings here before, so this one is paid in full.", rules: [], about: undefined }],
];
export function DepositPreview() {
  const [ok, setOk] = useState(false);
  return (
    <main className="mx-auto grid max-w-[1200px] gap-8 bg-surface p-4 sm:grid-cols-3" style={{ "--bf-acc": "var(--brand)", "--bf-on-acc": "var(--on-brand)" } as React.CSSProperties}>
      {CASES.map(([title, c]) => (
        <section key={title} className="grid content-start gap-5">
          <h2 className="text-caption text-ink-muted">{title}</h2>
          <DepositStep {...base} {...c} accepted={ok} onAccept={setOk} />
        </section>
      ))}
    </main>
  );
}
