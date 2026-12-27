// Plain words for the payment log in Tikka admin (lib/payment-tries.ts). Pure, so it's tested.

export type TryOutcome = "started" | "start_failed" | "paid" | "failed" | "abandoned" | "reversed";

export const TRY_KIND: Record<string, string> = {
  deposit: "Booking deposit",
  pay_link: "Payment link",
  plus: "Tikka Plus",
  drop: "Offer",
  other: "Payment",
};

/** The badge and the one line that says what happened, in words an admin can act on. */
export function tryStatus(t: { outcome: TryOutcome; attempts: number | null; message: string | null; channel: string | null }): { label: string; tone: "good" | "bad" | "wait"; line: string } {
  const how = t.channel === "bank_transfer" ? " by transfer" : t.channel === "card" ? " by card" : t.channel === "ussd" ? " by USSD" : "";
  switch (t.outcome) {
    case "paid":
      return { label: "Paid", tone: "good", line: `Paid${how}.` };
    case "start_failed":
      return { label: "Didn't start", tone: "bad", line: `Paystack refused to open the payment page${t.message ? `: “${t.message}”` : "."}` };
    case "failed":
      return { label: "Failed", tone: "bad", line: `The payment failed${how}${t.message ? `: “${t.message}”` : "."}` };
    case "reversed":
      return { label: "Reversed", tone: "bad", line: `Paid${how}, then reversed${t.message ? `: “${t.message}”` : "."}` };
    case "abandoned":
      return {
        label: "Not paid",
        tone: "bad",
        line:
          (t.attempts ?? 0) > 0
            ? `They tried ${t.attempts} ${t.attempts === 1 ? "time" : "times"}${how} and didn't finish${t.message ? `: “${t.message}”` : "."}`
            : "Opened the payment page and didn't pay. A transfer of a different amount is sent back by Paystack and shows like this too.",
      };
    default:
      return { label: "Waiting", tone: "wait", line: "Paystack's payment page opened. Tikka asks Paystack what happened after 20 minutes." };
  }
}

/** Paystack's log of the customer's steps, as short lines ("0:42 Opened the transfer details"). */
export function tryHistory(history: { type?: string; message?: string; time?: number }[]): string[] {
  return history
    .filter((h) => h && (h.message || h.type))
    .slice(0, 20)
    .map((h) => {
      const at = typeof h.time === "number" ? `${Math.floor(h.time / 60)}:${String(h.time % 60).padStart(2, "0")} ` : "";
      return `${at}${(h.message || h.type || "").trim()}`;
    });
}
