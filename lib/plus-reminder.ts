// "Your Tikka Plus ends soon" (docs/PLAN_DEC_2026.md, Step 7): the words of the web push sent 3 days
// before Plus ends and on its last day (lib/plus-reminder-data.ts sends it). Plain, no pressure words.

export type PlusReminderKind = "three_days" | "last_day";

export function plusReminderText(kind: PlusReminderKind, dropsLeft: number): { title: string; body: string; url: string; tag: string } {
  const drops = dropsLeft > 0 ? ` You still have ${dropsLeft === 1 ? "a drop" : `${dropsLeft} drops`} to use before then.` : "";
  return kind === "last_day"
    ? { title: "Your Tikka Plus ends today", body: `Keep your drops and your place at the top of search: 3 months is ₦25,000.${drops}`, url: "/app/plus", tag: "plus-ends" }
    : { title: "Your Tikka Plus ends in 3 days", body: `Renew to keep a drop every month and your place at the top of search.${drops}`, url: "/app/plus", tag: "plus-ends" };
}
