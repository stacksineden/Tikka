import "server-only";

// "Want to hear about offers?" on the booking pass (27 Dec 2026). It used to be a tick on the booking
// sheet; asking after they've booked keeps booking short. It's the same choice as before
// (bookings.future_offers): it reaches the business's list only once they come in (rule 12). Only for
// bookings clients made themselves, still to come, and only ever turned on here: STOP turns it off.

import type { Booking } from "./bookings";
import { demoBookingByToken } from "./bookings-data";
import { adminClient } from "./supabase/admin";

const demoOne = (token: string) => demoBookingByToken(token)?.booking as (Booking & { futureOffers?: boolean }) | undefined;
const open = (source: string, status: string, startsAt: string, on: boolean) => source === "page" && status === "booked" && new Date(startsAt) > new Date() && !on;

export async function passOffersAsk(token: string): Promise<boolean> {
  const d = demoOne(token);
  if (d) return open(d.source, d.status, d.startsAt, !!d.futureOffers);
  const { data } = await adminClient().from("bookings").select("source, status, starts_at, future_offers").eq("view_token", token).maybeSingle();
  return !!data && open(data.source, data.status, data.starts_at, data.future_offers);
}

export async function wantOffers(token: string): Promise<boolean> {
  const d = demoOne(token);
  if (d) return (d.futureOffers = true);
  const { data, error } = await adminClient().from("bookings").update({ future_offers: true }).eq("view_token", token).eq("source", "page").eq("status", "booked").gt("starts_at", new Date().toISOString()).select("id");
  return !error && !!data?.length;
}
