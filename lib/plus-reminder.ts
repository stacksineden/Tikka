// "Your Tikka Plus ends soon" (docs/PLAN_DEC_2026.md, Step 7): the words of the web push sent 3 days
// before Plus ends and on its last day (lib/plus-reminder-data.ts sends it). Plain, no pressure words.

import { LIMITED_OFFERS } from "./features";
import { PLAN_NAMES } from "./plus";

export type PlusReminderKind = "three_days" | "last_day";

export function plusReminderText(kind: PlusReminderKind, dropsLeft: number, assistant = "Spark", plan: "plus" | "pro" = "plus"): { title: string; body: string; url: string; tag: string } {
  const drops = LIMITED_OFFERS && dropsLeft > 0 ? ` You still have ${dropsLeft === 1 ? "a limited offer" : `${dropsLeft} offers`} to use before then.` : "";
  const name = PLAN_NAMES[plan];
  const keep = plan === "pro" ? "your space for clients' files and your whole team" : `${assistant}'s full list${LIMITED_OFFERS ? ", your offers" : ""} and your loyalty card`;
  return kind === "last_day"
    ? { title: `Your ${name} ends today`, body: `Renew to keep ${keep} going.${drops}`, url: "/app/plus", tag: "plus-ends" }
    : { title: `Your ${name} ends in 3 days`, body: `Renew to keep ${keep} going.${drops}`, url: "/app/plus", tag: "plus-ends" };
}
