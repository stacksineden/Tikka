import "server-only";

// The reason to come back on a customer's own pages (the second visit, phase 1, 13 Dec 2026): their
// used Tikka, their booking pass and their receipt show a visit already booked (or "Book your next
// visit"), the next-visit reward waiting, and the loyalty card. come_back() finds the person by the
// page's own token; never the number. Real businesses only (the demo has none of these joined up).

import { connection } from "next/server";
import { whenLabel } from "./bookings";
import { shortDate } from "./format";
import { rewardWords, welcomeWords, friendUrl } from "./bring-friend";
import { siteUrl } from "./supabase/env";
import { cardLine, halfAt, rewardGets, rewardLabel, stampsText, type LoyaltyState } from "./loyalty";
import { toReward, type RewardRow } from "./loyalty-data";
import { adminClient } from "./supabase/admin";

export interface ComeBack {
  businessName: string;
  businessSlug: string;
  bookingsOn: boolean;
  /** A visit they already booked: "Sat 9 Jan, 10:00am · Soft glam" and its pass. */
  next: { when: string; service: string; token: string } | null;
  /** Their next-visit Tikka, still to use: its card link, and whether a booking already carries it. */
  reward: { title: string; until: string; token: string | null; booked: boolean } | null;
  /** The loyalty card (Tikka Plus, on): stamps and the next reward, or one waiting; the card link once sent. */
  loyalty: { stamps: string; line: string; token: string | null } | null;
  /** Bring a friend (Tikka Plus, on): their own link, what a friend gets and their thank-you. */
  friend: { url: string; welcome: string; thanks: string } | null;
}

type Row = {
  business: { name: string; slug: string };
  bookings_on: boolean;
  next: { starts_at: string; service: string; token: string } | null;
  reward: { title: string; expires_at: string; token: string | null; booked: boolean } | null;
  loyalty: { size: number; half: RewardRow; full: RewardRow; token: string | null; on_card: number | null; half_used: boolean | null; ready: { label: string; until: string }[] | null } | null;
  friend?: { token: string; welcome: RewardRow; thanks: RewardRow } | null;
};

export async function getComeBack(kind: "claim" | "booking" | "receipt", token: string): Promise<ComeBack | null> {
  await connection();
  if (!/^[\w-]{8,60}$/.test(token)) return null;
  try {
    const { data, error } = await adminClient().rpc("come_back", { p_kind: kind, p_token: token });
    if (error || !data) return null;
    const r = data as Row;
    return {
      businessName: r.business.name,
      businessSlug: r.business.slug,
      bookingsOn: r.bookings_on,
      next: r.next ? { when: whenLabel(r.next.starts_at), service: r.next.service, token: r.next.token } : null,
      reward: r.reward ? { title: r.reward.title, until: shortDate(r.reward.expires_at), token: r.reward.token, booked: r.reward.booked } : null,
      loyalty: r.loyalty ? loyaltyLines(r.loyalty) : null,
      friend: friendLines(r),
    };
  } catch {
    return null;
  }
}

function loyaltyLines(l: NonNullable<Row["loyalty"]>): ComeBack["loyalty"] {
  const full = toReward(l.full);
  if (!full) return null;
  const half = toReward(l.half);
  const onCard = l.on_card ?? 0;
  const ready = l.ready?.[0];
  const s = { onCard, size: l.size, halfAt: half ? halfAt(l.size) : null, halfUsed: !!l.half_used } as LoyaltyState;
  return {
    stamps: stampsText(s),
    line: ready ? `Ready for you: ${ready.label}, until ${shortDate(ready.until)}.` : onCard === 0 ? `Every visit gets a stamp. After ${l.size} visits, ${rewardGets(rewardLabel(full))}.` : cardLine(s, { half, full }).replace(/([^!.])$/, "$1."),
    token: l.token,
  };
}

function friendLines(r: Row): ComeBack["friend"] {
  const welcome = r.friend ? toReward(r.friend.welcome) : null;
  const thanks = r.friend ? toReward(r.friend.thanks) : null;
  if (!r.friend || !welcome || !thanks) return null;
  return { url: friendUrl(siteUrl(), r.business.slug, r.friend.token), welcome: welcomeWords(welcome), thanks: rewardWords(thanks) };
}
