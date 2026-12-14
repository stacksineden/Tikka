import { NextResponse } from "next/server";
import { startDepositCheckout } from "@/lib/deposit-checkout";
import { paystackMode } from "@/lib/paystack";
import { tooMany } from "@/lib/rate-limit";
import { dbSwitchToCard } from "@/lib/transfers-db";

// "Pay by card instead" on a transfer booking, for businesses that take cards too: it becomes a
// Paystack booking (email for the receipt) and goes on to Paystack's page.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: string; email?: string } | null;
  const token = String(body?.token ?? "");
  const email = String(body?.email ?? "").trim().slice(0, 120);
  const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: { "Cache-Control": "no-store" } });
  if (!/^[0-9a-f]{24}$/.test(token)) return fail("not_found", 404);
  if (await tooMany(request, "pay", token)) return fail("slow_down", 429);
  const kind = await dbSwitchToCard(token, email, paystackMode());
  if (kind !== "card") return fail(kind);
  const r = await startDepositCheckout(token);
  if (r.kind !== "url") return fail(r.kind);
  return NextResponse.json({ ok: true, url: r.url }, { headers: { "Cache-Control": "no-store" } });
}
