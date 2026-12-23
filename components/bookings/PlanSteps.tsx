import { Check } from "lucide-react";
import { naira } from "@/lib/format";
import { dueLabel, type PlanStep } from "@/lib/quote-parts";

/** Each payment of a plan, with its date and whether it's paid: the same list for the owner and the bride. */
export function PlanSteps({ steps }: { steps: PlanStep[] }) {
  return (
    <ol className="grid divide-y divide-line">
      {steps.map((s) => {
        const part = s.leftKobo > 0 && s.leftKobo < s.kobo;
        return (
          <li key={s.name} className="flex items-start justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="text-body block font-semibold">{s.name}</span>
              <span className={`text-caption block ${s.state === "late" ? "font-semibold text-danger" : "text-ink-muted"}`}>
                {s.state === "paid"
                  ? "Paid"
                  : s.state === "on_day"
                    ? "On the day"
                    : !s.due
                      ? "Not paid yet"
                      : s.state === "late"
                        ? `Was due ${dueLabel(s.due)}`
                        : s.state === "today"
                          ? "Due today"
                          : `Due ${dueLabel(s.due)}`}
                {part && ` · ${naira(s.leftKobo / 100)} left`}
              </span>
            </span>
            <span className={`text-body flex shrink-0 items-center gap-1.5 font-semibold ${s.state === "paid" ? "text-success" : ""}`}>
              {s.state === "paid" && <Check size={16} strokeWidth={3} aria-hidden="true" />}
              {naira(s.kobo / 100)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
