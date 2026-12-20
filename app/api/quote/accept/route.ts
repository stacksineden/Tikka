import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { sendBookingAlert } from "@/lib/push";
import { acceptQuote } from "@/lib/quotes-data";
import { tooMany } from "@/lib/rate-limit";

// The bride accepts her quote (lib/quotes.ts): a held booking for the quote's day and price, then
// her booking pass, which takes the deposit the usual way (a transfer to the business, or Paystack
// with the fee shown first). No deposit books it straight away. Rate-limited per visitor and IP.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: string; email?: string } | null;
  const token = typeof body?.token === "string" && /^[\w-]{10,60}$/.test(body.token) ? body.token : null;
  if (!token) return fail("not_found", 400);
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 120) : null;

  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  if (!token.startsWith("demo-") && (await tooMany(request, "quote_accept", visitorId))) return fail("slow_down", 429);

  const r = await acceptQuote(token, email || null);
  if (r.kind !== "booked" && r.kind !== "pay") return fail(r.kind);
  // Booked with no deposit: the owner hears now. A deposit sends its own alert once it's paid.
  const id = r.id;
  if (r.kind === "booked" && !r.again && id && !token.startsWith("demo-")) after(() => sendBookingAlert(id));
  const res = NextResponse.json({ ok: true, pass: r.token }, { headers: noStore });
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
