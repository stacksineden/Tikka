"use client";

import { useState } from "react";
import { DayRow, TakeSheet, type DayItem } from "@/components/today/DayRow";

const row = (key: string, more: Partial<DayItem>): DayItem => ({ key, kind: "booking", at: "", time: "2:30pm", name: "Joy", phone: "+2348030000001", what: "Soft glam", bookingId: key, state: "coming", totalKobo: 0, paidKobo: 0, leftKobo: 0, depositKobo: 0, depositCounts: true, tikkaOffKobo: 2_600_000, free: true, ...more });

export function Rows() {
  const [take, setTake] = useState<DayItem | null>(null);
  const say = () => {};
  return (
    <section className="grid gap-3">
      <h2 className="text-title">Today</h2>
      {[
        row("1", {}),
        row("2", { state: "paidfull", codeToCheck: true }),
        row("3", { state: "done", saleId: "s", codeToCheck: true }),
        row("4", { name: "Ada", state: "left", totalKobo: 2_600_000, leftKobo: 2_600_000, free: false, tikkaOffKobo: undefined, maybeFree: true }),
      ].map((x) => (
        <DayRow key={x.key} x={x} businessName="Glow Studio" onTake={() => setTake(x)} onAdd={say} onRemind={say} onDone={say} />
      ))}
      {take && <TakeSheet x={take} businessName="Glow Studio" payLinks={false} onClose={() => setTake(null)} onDone={say} />}
    </section>
  );
}
