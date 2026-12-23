import "server-only";

// Sends the assistant's nudge (lib/waiting-nudge.ts has the words) at 13:00 WAT, before the check-in:
// waiting_nudge_sent() records it and takes the check-in's place for the day, so an owner never gets
// both. The demo only previews it (Money, "Send the nudge now").

import webpush from "web-push";
import { assistantName } from "./assistant-name";
import { watParts } from "./bookings";
import { getBusiness } from "./data";
import { owedList } from "./ledger";
import { getLedger } from "./ledger-data";
import { getJobMarks } from "./jobs-data";
import { OWED_AGAIN_DAYS } from "./jobs";
import { pushConfigured } from "./push";
import { getQuoteRequests } from "./quote-requests-data";
import { adminClient } from "./supabase/admin";
import type { SessionUser } from "./types";
import { waitingNudgeText } from "./waiting-nudge";

type Row = {
  business_id: string;
  assistant_name: string | null;
  day: string;
  to_check: number;
  quotes: number;
  quote_name: string | null;
  starts: number;
  start_name: string | null;
  owed: number;
  owed_kobo: number;
  owed_name: string | null;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null;
};

const DAY = 86_400_000;

/** As it would say it now, for the demo's "Send it now" (quotes and balances; null: nothing waiting). */
export async function waitingNudgeFor(user: Pick<SessionUser, "id" | "role">, now = new Date()) {
  if (user.role !== "owner") return null;
  const b = await getBusiness(user);
  if (!b) return null;
  const today = watParts(now).day;
  const [ledger, marks, asked] = await Promise.all([getLedger(user), getJobMarks(user, b), getQuoteRequests(user, b)]);
  const rested = (id: string) => marks.some((m) => m.kind === "owed" && m.ref === id && now.getTime() - new Date(m.at).getTime() < OWED_AGAIN_DAYS * DAY);
  const owed = owedList(ledger).filter(({ sale }) => sale.phone && watParts(new Date(new Date(sale.at).getTime() + DAY)).day < today && !rested(sale.id));
  const quotes = asked.filter((q) => watParts(q.createdAt).day < today);
  return waitingNudgeText({
    assistant: assistantName(b),
    day: today,
    waiting: {
      toCheck: 0,
      quotes: quotes.length,
      quoteName: quotes[0]?.firstName,
      starts: 0,
      owed: new Set(owed.map((o) => o.sale.phone)).size,
      owedKobo: owed.reduce((t, o) => t + o.owedKobo, 0),
      owedName: owed[0]?.sale.name,
    },
  });
}

/** Returns how many businesses got one. Never throws. `again`: development only. */
export async function sendWaitingNudges({ again = false }: { again?: boolean } = {}): Promise<number> {
  if (!pushConfigured()) return 0;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let sent = 0;
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("waiting_nudges", { p_again: again });
    for (const r of (data ?? []) as Row[]) {
      if (!r.subscriptions?.length) continue;
      const day = String(r.day).slice(0, 10);
      const alert = waitingNudgeText({
        assistant: assistantName({ assistantName: r.assistant_name ?? undefined }),
        day,
        waiting: {
          toCheck: r.to_check,
          quotes: r.quotes,
          quoteName: r.quote_name ?? undefined,
          starts: r.starts,
          startName: r.start_name ?? undefined,
          owed: r.owed,
          owedKobo: Number(r.owed_kobo) || 0,
          owedName: r.owed_name ?? undefined,
        },
      });
      if (!alert) continue;
      // Recorded before it goes: a second call sends nothing.
      if (!again) {
        const { data: fresh } = await admin.rpc("waiting_nudge_sent", { p_business: r.business_id, p_day: day });
        if (fresh !== true) continue;
      }
      let got = 0;
      for (const s of r.subscriptions) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(alert), { TTL: 4 * 3600 });
          got++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await admin.rpc("forget_push_endpoint", { p_endpoint: s.endpoint });
        }
      }
      if (got) sent++;
    }
  } catch {
    // A failed send never breaks the job; the check-in still goes.
  }
  return sent;
}
