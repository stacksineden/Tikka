import "server-only";

// "What Tikka Plus brought you this month" (rules in lib/plus-value.ts). Owners only: it reads the
// client book and the loyalty data, which hold numbers (rule 4); names, counts and naira leave here,
// never a number. Real businesses count from the start of this month of Tikka Plus; the demo has no Tikka Plus,
// so it shows the last 30 days as a preview (of its frozen clock, or the real one for a business made in the new setup).

import { getClients } from "./clients-data";
import type { Client } from "./clients";
import { isDbId, leadsNow } from "./data";
import { getFollowUpMarks } from "./follow-up-data";
import type { FollowUpMark } from "./follow-up";
import { getLoyalty, type LoyaltyData } from "./loyalty-data";
import { dbPlusFrom } from "./plus-db";
import { plusMonthStart, plusValue, type PlusValue } from "./plus-value";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;

/** Follow up's messages and when Tikka Plus began. A gifted month has no payment: count from `since`. */
export async function getPlusMessages(user: Owner, b: Business, since: Date): Promise<{ marks: FollowUpMark[]; plusFrom?: Date }> {
  if (!isDbId(b.id)) return { marks: await getFollowUpMarks(user, b) };
  const [marks, from] = await Promise.all([getFollowUpMarks(user, b).catch(() => []), dbPlusFrom(b.id).catch(() => null)]);
  return { marks, plusFrom: from ?? since };
}

export async function getPlusValue(
  user: Owner,
  b: Business,
  pre?: { clients?: Client[]; loyalty?: LoyaltyData | null; now?: Date },
): Promise<PlusValue | null> {
  if (user.role !== "owner") return null;
  const demo = !isDbId(b.id);
  const now = pre?.now ?? (demo && !b.trades?.length ? await leadsNow(user) : new Date());
  const since = demo ? new Date(now.getTime() - 30 * 86_400_000) : plusMonthStart(b.plusUntil, now);
  if (!since) return null;
  const [clients, loyalty, messages] = await Promise.all([pre?.clients ?? getClients(user), pre?.loyalty !== undefined ? pre.loyalty : getLoyalty(user).catch(() => null), getPlusMessages(user, b, since)]);
  return plusValue({ clients, uses: loyalty?.uses ?? [], referrals: loyalty?.referrals ?? [], ...messages, since, now });
}
