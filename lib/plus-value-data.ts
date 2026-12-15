import "server-only";

// "What Tikka Plus brought you this month" (rules in lib/plus-value.ts). Owners only: it reads the
// client book and the loyalty data, which hold numbers (rule 4), though only counts and naira leave
// here. Real businesses count from the start of this month of Tikka Plus; the demo has no Tikka Plus,
// so it shows the last 30 days of its frozen clock as a preview.

import { getClients } from "./clients-data";
import type { Client } from "./clients";
import { isDbId, leadsNow } from "./data";
import { getLoyalty, type LoyaltyData } from "./loyalty-data";
import { plusMonthStart, plusValue, type PlusValue } from "./plus-value";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;

export async function getPlusValue(
  user: Owner,
  b: Pick<Business, "id" | "plusUntil">,
  pre?: { clients?: Client[]; loyalty?: LoyaltyData | null; now?: Date },
): Promise<PlusValue | null> {
  if (user.role !== "owner") return null;
  const demo = !isDbId(b.id);
  const now = pre?.now ?? (demo ? await leadsNow(user) : new Date());
  const since = demo ? new Date(now.getTime() - 30 * 86_400_000) : plusMonthStart(b.plusUntil, now);
  if (!since) return null;
  const [clients, loyalty] = await Promise.all([pre?.clients ?? getClients(user), pre?.loyalty !== undefined ? pre.loyalty : getLoyalty(user).catch(() => null)]);
  return plusValue({ clients, uses: loyalty?.uses ?? [], referrals: loyalty?.referrals ?? [], since, now });
}
