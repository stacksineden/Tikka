"use client";

import { daysInMonth, MONTHS } from "@/lib/birthdays";

/** Day and month, never the year. `value` is "MM-DD", with either half empty until it's picked. */
export function BirthdayPicker({ value, onChange, id }: { value: { month: string; day: string }; onChange: (v: { month: string; day: string }) => void; id: string }) {
  const days = value.month ? daysInMonth(value.month) : 31;
  return (
    <div className="grid grid-cols-[1fr_1.6fr] gap-2">
      <select id={`${id}-day`} aria-label="Day" className="input h-13 text-[17px]" value={value.day} onChange={(e) => onChange({ ...value, day: e.target.value })}>
        <option value="">Day</option>
        {Array.from({ length: days }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => (
          <option key={d} value={d}>
            {Number(d)}
          </option>
        ))}
      </select>
      <select
        id={`${id}-month`}
        aria-label="Month"
        className="input h-13 text-[17px]"
        value={value.month}
        onChange={(e) => onChange({ month: e.target.value, day: e.target.value && Number(value.day) > daysInMonth(e.target.value) ? "" : value.day })}
      >
        <option value="">Month</option>
        {MONTHS.map((m, i) => (
          <option key={m} value={String(i + 1).padStart(2, "0")}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );
}
export const pickedBirthday = (v: { month: string; day: string }) => (v.month && v.day ? `${v.month}-${v.day}` : "");
