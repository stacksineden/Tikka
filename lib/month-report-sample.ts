// DEV ONLY: a made-up December and November for /dev/report (screen and PDF).
import type { Client, ClientVisit } from "./clients";
import type { Ledger } from "./ledger";
import { monthReport, type MonthReport } from "./month-report";

export function sampleReport(o: { spending: boolean; month?: string }): MonthReport {
  const now = new Date("2027-01-02T12:00:00Z");
  const services = ["Knotless braids", "Soft glam", "Gel nails with tips and nail art", "Silk press"];
  const price = [2_500_000, 3_000_000, 1_200_000, 1_500_000];
  const sales: Ledger["sales"] = [];
  const people = new Map<number, ClientVisit[]>();
  for (let d = 0; d < 61; d++) {
    const day = new Date(Date.UTC(2026, 10, 1 + d, 10));
    const wd = day.getUTCDay();
    const n = [0, 1, d > 40 ? 0 : 1, 1, 1, 3, 2][wd];
    for (let i = 0; i < n; i++) {
      const s = (d + i) % 4;
      const who = (d * 3 + i * 7) % 34;
      const at = day.toISOString();
      sales.push({ id: `${d}-${i}`, at, name: `Customer ${who}`, item: services[s], totalKobo: price[s], payments: [{ at, kobo: price[s], method: (["cash", "transfer", "transfer", "pay_link"] as const)[(d + i) % 4] }] });
      const used = d > 32 && d % 9 === 0;
      people.set(who, [...(people.get(who) ?? []), { at, kind: "sale", title: services[s], paidKobo: price[s], owedKobo: 0, status: "paid", methods: ["cash"], ...(used ? { tikka: { reward: "Free hair wash", used: true } } : {}) }]);
    }
  }
  const clients = [...people].map(([k, history]) => ({ key: `c${k}`, name: `Customer ${k}`, phone: `+23480300000${String(k).padStart(2, "0")}`, history })) as unknown as Client[];
  const ledger: Ledger = {
    sales,
    expenses: o.spending ? [{ id: "e1", at: "2026-12-04T10:00:00Z", kind: "Products", kobo: 6_500_000 }, { id: "e2", at: "2026-11-04T10:00:00Z", kind: "Products", kobo: 4_000_000 }] : [],
    regular: [],
  };
  const bookings = Array.from({ length: 22 }, (_, i) => ({ id: `b${i}`, startsAt: `2026-12-${String(i + 1).padStart(2, "0")}T10:00:00Z`, status: i === 4 || i === 15 ? "no_show" : !o.spending && i === 9 ? "booked" : "arrived" }));
  return monthReport({ key: o.month ?? "2026-12", now, ledger, deposits: [], clients, bookings, marks: [3, 8, 12].map((k) => ({ phone: `+23480300000${String(k).padStart(2, "0")}`, kind: "back", ref: "x", skipped: false, at: "2026-12-02T09:00:00Z" })), hours: { weekdays: { open: true, from: "09:00", to: "18:00" }, saturday: { open: true, from: "09:00", to: "18:00" }, sunday: { open: false, from: "", to: "" } } });
}
