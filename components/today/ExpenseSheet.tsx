"use client";

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addExpenseAction, editExpenseAction } from "@/app/app/today-actions";
import { watParts } from "@/lib/bookings";
import { dayBefore, EXPENSE_KINDS, SPENT_DAYS_BACK, spentAt, type ExpenseKind } from "@/lib/ledger";
import { Chip, NairaInput, Sheet } from "./Sheet";

/** Something already added, being changed: its amount, what it was for and the day it was spent. */
export interface ExpenseEdit {
  id: string;
  kind: "once" | "regular";
  what: ExpenseKind;
  naira: number;
  /** The day it was spent (WAT); a regular cost has none. */
  day?: string;
}

const dayWords = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** "Something you spent": once, or a regular cost Tikka counts every week or month. With `edit`, changes one already added. */
export function ExpenseSheet({ kind, regular, edit, onClose }: { kind?: ExpenseKind; regular?: boolean; edit?: ExpenseEdit; onClose: () => void }) {
  const router = useRouter();
  const [pick, setPick] = useState<ExpenseKind>(edit?.what ?? kind ?? (regular ? "Rent" : "Products"));
  const [amount, setAmount] = useState(edit?.naira ?? 0);
  const [every, setEvery] = useState<"" | "week" | "month">(regular ? "month" : "");
  const today = watParts(new Date()).day;
  const yesterday = dayBefore(today, 1);
  const [day, setDay] = useState(edit?.day ?? today);
  const [other, setOther] = useState(!!edit?.day && edit.day !== today && edit.day !== yesterday);
  const asksDay = edit ? !!edit.day : !every;
  const dayOk = day === edit?.day || !!spentAt(day, new Date());
  const [problem, setProblem] = useState<string>();
  const [pending, start] = useTransition();

  function save() {
    if (!amount) return setProblem("Type how much you spent.");
    if (asksDay && !dayOk) return setProblem("Pick the day you spent it, from the past year up to today.");
    start(async () => {
      const r = edit
        ? await editExpenseAction(edit.kind, edit.id, { kind: pick, naira: amount, day: asksDay ? day : undefined })
        : await addExpenseAction({ kind: pick, naira: amount, every: every || undefined, day: asksDay ? day : undefined });
      if (!r.ok) return setProblem("That didn't save. Try again.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Sheet title={edit ? "Change what you spent" : regular ? "A regular cost" : "Something you spent"} onClose={onClose}>
      <div>
        <span className="text-label mb-1.5 block">What was it?</span>
        <div className="flex flex-wrap gap-2">
          {EXPENSE_KINDS.map((k) => (
            <Chip key={k} on={pick === k} onClick={() => setPick(k)}>
              {k}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="x-amount" className="text-label mb-1.5 block">
          How much?
        </label>
        <NairaInput id="x-amount" value={amount} onChange={setAmount} label="How much you spent" />
      </div>
      {asksDay && (
        <div>
          <span className="text-label mb-1.5 block">When did you spend it?</span>
          <div className="flex flex-wrap gap-2">
            <Chip on={!other && day === today} onClick={() => (setOther(false), setDay(today), setProblem(undefined))}>
              Today
            </Chip>
            <Chip on={!other && day === yesterday} onClick={() => (setOther(false), setDay(yesterday), setProblem(undefined))}>
              Yesterday
            </Chip>
            <Chip on={other} onClick={() => (setOther(true), setDay(other || edit?.day ? day : dayBefore(today, 2)), setProblem(undefined))}>
              Another day
            </Chip>
          </div>
          {other && <input type="date" aria-label="The day you spent it" className="input mt-2 h-12" value={day} min={dayBefore(today, SPENT_DAYS_BACK)} max={today} onChange={(e) => (setDay(e.target.value), setProblem(undefined))} />}
          {day !== today && dayOk && <p className="text-caption mt-1.5 text-ink-muted">Money will count it on {dayWords(day)}.</p>}
        </div>
      )}
      {edit?.kind === "regular" && <p className="text-caption -mt-2 text-ink-muted">This changes it for every week or month it&apos;s counted.</p>}
      {!edit && (
      <div>
        <span className="text-label mb-1.5 block">Does it happen regularly?</span>
        <div className="flex flex-wrap gap-2">
          <Chip on={every === ""} onClick={() => setEvery("")}>
            No, just once
          </Chip>
          <Chip on={every === "week"} onClick={() => setEvery("week")}>
            Every week
          </Chip>
          <Chip on={every === "month"} onClick={() => setEvery("month")}>
            Every month
          </Chip>
        </div>
        <p className="text-caption mt-1.5 text-ink-muted">Regular costs are counted for you, so you only add them once.</p>
      </div>
      )}
      {problem && (
        <p role="alert" className="text-body text-danger">
          {problem}
        </p>
      )}
      <button type="button" className="btn btn-lg w-full rounded-pill" onClick={save} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} {edit ? "Save the change" : "Save"}
      </button>
    </Sheet>
  );
}
