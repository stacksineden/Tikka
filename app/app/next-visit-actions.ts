"use server";

import { revalidatePath } from "next/cache";
import { getBookingRules, serviceMinutes } from "@/lib/bookings-data";
import { cleanChoice, type BookingChoice } from "@/lib/booking-price";
import { getBusiness, isDbId, memberBusinessId } from "@/lib/data";
import { nextVisitDay } from "@/lib/next-visit";
import { getSessionUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { BookingRules } from "@/lib/bookings";
import type { BoardService } from "@/components/bookings/BookingsBoard";

// "Book their next visit" at the counter (the second visit, phase 1). Owners and staff; the name and
// number come from the code inside the database (next_visit_prompt(), book_next_visit()), so staff
// book without ever seeing the number (rule 4). Real businesses only: the demo has no counter bookings.

export type NextVisitPrompt = {
  name: string;
  /** The next-visit reward waiting for them, and until when. */
  reward: { title: string; until: string } | null;
  /** A visit they already have booked. */
  next: { at: string; service: string } | null;
  /** Bookings are on: the services, the free times and the suggested day. */
  book: { services: BoardService[]; rules: BookingRules; startDay: string | null } | null;
};

async function team() {
  const user = await getSessionUser();
  if (!user || !isDbId(user.id)) return null;
  const id = await memberBusinessId(user);
  const b = id ? await getBusiness({ id }) : null;
  return b && isDbId(b.id) ? { user, b } : null;
}

export async function nextVisitAction(code: string, serviceName?: string): Promise<NextVisitPrompt | null> {
  const t = await team();
  if (!t) return null;
  const sb = await createClient();
  const { data, error } = await sb.rpc("next_visit_prompt", { p_business: t.b.id, p_code: code });
  const r = data as { kind: string; name?: string; bookings_on?: boolean; reward?: { title: string; expires_at: string } | null; next?: { starts_at: string; service: string } | null } | null;
  if (error || !r || r.kind !== "prompt") return null;
  let book: NextVisitPrompt["book"] = null;
  const services = t.b.services.filter((s) => s.id && !(s.priceKind === "ask")).map((s) => ({ id: s.id!, name: s.name, minutes: serviceMinutes(s), item: s }));
  if (r.bookings_on && services.length) {
    const rules = await getBookingRules(t.b.id, t.b);
    if (rules) book = { services, rules, startDay: nextVisitDay(new Date(), serviceName, t.b.category) };
  }
  return {
    name: r.name ?? "them",
    reward: r.reward ? { title: r.reward.title, until: r.reward.expires_at } : null,
    next: r.next ? { at: r.next.starts_at, service: r.next.service } : null,
    book,
  };
}

export type BookNextResult = { ok: true; at: string; service: string; reward: string | null } | { ok: false; error: string };

const PROBLEM: Record<string, string> = {
  too_soon: "Pick a later time.",
  too_far: "That's further ahead than you take bookings.",
  closed: "You're closed then. Pick another time.",
  taken: "That time just filled up. Pick another.",
  off: "Bookings are paused. The owner can turn them on in Booking settings.",
  needs_price: "That service needs a price before it can be booked.",
  bad_service: "That service isn't on the page any more.",
  not_found: "We couldn't find that code. Scan it again.",
};

export async function bookNextVisitAction(input: { code: string; serviceId: string; startsAt: string; choice?: BookingChoice }): Promise<BookNextResult> {
  const t = await team();
  if (!t) return { ok: false, error: "Only the business's team can book." };
  const start = new Date(input.startsAt);
  if (Number.isNaN(start.getTime())) return { ok: false, error: "Pick a time." };
  const sb = await createClient();
  const { data, error } = await sb.rpc("book_next_visit", {
    p_business: t.b.id,
    p_code: input.code,
    p_service: input.serviceId,
    p_start: start.toISOString(),
    p_choice: cleanChoice(input.choice) ?? null,
  });
  const r = data as { kind: string; starts_at?: string; service?: string; reward?: string | null } | null;
  if (error || !r) return { ok: false, error: "That didn't save. Check your connection and try again." };
  if (r.kind !== "booked") return { ok: false, error: PROBLEM[r.kind] ?? "That time can't be booked. Pick another." };
  revalidatePath("/app", "layout");
  return { ok: true, at: r.starts_at!, service: r.service!, reward: r.reward ?? null };
}
