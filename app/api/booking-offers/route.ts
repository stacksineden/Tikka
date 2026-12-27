import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { wantOffers } from "@/lib/booking-offers";
import { VISITOR_COOKIE } from "@/lib/claim";
import { tooMany } from "@/lib/rate-limit";

// "Yes, tell me" on the booking pass (lib/booking-offers.ts): whoever holds the pass says yes to offers.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" && /^[0-9a-z_-]{8,64}$/i.test(body.token) ? body.token : null;
  if (!token) return NextResponse.json({ ok: false }, { status: 400 });
  if (await tooMany(request, "booking_offers", (await cookies()).get(VISITOR_COOKIE)?.value)) return NextResponse.json({ ok: false }, { status: 429 });
  const ok = await wantOffers(token).catch(() => false);
  return NextResponse.json({ ok }, { status: ok ? 200 : 409, headers: { "Cache-Control": "no-store" } });
}
