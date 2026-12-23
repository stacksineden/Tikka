import { NextResponse } from "next/server";
import { demoPayPart } from "@/lib/bookings-data";
import { dbPayBookingPart } from "@/lib/bookings-db";
import { paystackMode } from "@/lib/paystack";
import { tooMany } from "@/lib/rate-limit";

// The bride pays the next part of her booking (or everything left) from her pass
// (lib/quote-parts.ts): the server works out the amount and gives back a payment link, paid like
// any other. The browser only says "next" or "all". The demo pretends it's paid.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: string; all?: boolean } | null;
  const token = typeof body?.token === "string" && /^[\w-]{10,60}$/.test(body.token) ? body.token : null;
  const noStore = { "Cache-Control": "no-store" };
  const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });
  if (!token) return fail("not_found", 404);
  const all = body?.all === true;

  if (process.env.NODE_ENV !== "production") {
    const demo = await demoPayPart(token, all);
    if (demo) return demo.kind === "demo_paid" ? NextResponse.json({ ok: true, url: `/bk/${token}` }, { headers: noStore }) : fail(demo.kind);
  }
  if (await tooMany(request, "pay", token)) return fail("slow_down", 429);
  const r = await dbPayBookingPart(token, all, paystackMode());
  if (r.kind !== "link" || !r.token) return fail(r.kind);
  return NextResponse.json({ ok: true, url: `/pay/${r.token}` }, { headers: noStore });
}
