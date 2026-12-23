import { PlusGate } from "@/components/plus/PlusGate";
import { monthName, peopleLine, type MonthPeople } from "@/lib/month-report";

/** Free: the month's one real line, and what the full report adds with Tikka Plus. */
export function MonthLine({ month, people, running }: { month: string; people: MonthPeople; running: boolean }) {
  const line = peopleLine(people);
  return (
    <>
      <section className="grid gap-1.5 rounded-card bg-night p-5 text-on-night" data-theme="light">
        <h2 className="text-label text-on-night-muted">{running ? `${monthName(month)} so far` : monthName(month)}</h2>
        <p className="text-[22px] leading-snug font-bold">{line ? `${line}.` : "Nobody marked as came in yet."}</p>
        {!line && <p className="text-body text-on-night-muted">Mark customers on Today as they come in, and your month fills in here.</p>}
      </section>
      <PlusGate
        title="See your whole month"
        lines={[
          "What came in, what you spent and what you really kept, month by month",
          "Your best services, your best days and the quiet ones to fill",
          "Bookings, people who didn't show up, and who came back",
          "What your drops and loyalty card brought in",
          "A one-page PDF for your accountant",
        ]}
      />
    </>
  );
}
