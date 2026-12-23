// The assistant's nudge (web push, 23 Dec 2026): "Ayo · 3 things are waiting for you". Only when
// something that matters has waited since at least yesterday; it takes the place of that day's 1pm
// check-in, at most once every 3 days (supabase/migrations/20261231870000_waiting_nudge.sql). Pure,
// so the tests pin the words. Shows on the lock screen: first names and totals, never a number.

export interface Waiting {
  /** Transfers customers say they sent, not answered yet. */
  toCheck: number;
  quotes: number;
  quoteName?: string;
  /** Didn't finish booking, not messaged. */
  starts: number;
  startName?: string;
  /** People who owe, and how much in all. */
  owed: number;
  owedKobo: number;
  owedName?: string;
}

const first = (name: string | undefined, other: string) => name?.trim().split(/\s+/)[0] || other;
const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");

/** Null when nothing is waiting: no nudge for the sake of it. */
export function waitingNudgeText(a: { assistant: string; day: string; waiting: Waiting }): { title: string; body: string; url: string; tag: string } | null {
  const w = a.waiting;
  const n = w.toCheck + w.quotes + w.starts + w.owed;
  if (n <= 0) return null;
  const parts: string[] = [];
  if (w.toCheck) parts.push(w.toCheck === 1 ? "1 payment to check" : `${w.toCheck} payments to check`);
  if (w.quotes) parts.push(w.quotes === 1 ? `${first(w.quoteName, "someone")} wants a quote` : `${w.quotes} people want a quote`);
  if (w.starts) parts.push(w.starts === 1 ? `${first(w.startName, "someone")} didn't finish booking` : `${w.starts} people didn't finish booking`);
  if (w.owed) parts.push(w.owed === 1 ? `${first(w.owedName, "someone")} owes you ${naira(w.owedKobo)}` : `${w.owed} people owe you ${naira(w.owedKobo)}`);
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  // Only checking a payment has no message to send.
  const how = n === w.toCheck ? "Tap to check." : "Tap, the messages are ready to send.";
  return {
    title: `${a.assistant} · ${n === 1 ? "1 thing is" : `${n} things are`} waiting for you`,
    body: `${list.charAt(0).toUpperCase()}${list.slice(1)}. ${how}`,
    url: "/app",
    tag: `waiting-${a.day}`,
  };
}
