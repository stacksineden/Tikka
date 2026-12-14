import { NextResponse } from "next/server";
import { tooMany } from "@/lib/rate-limit";
import { dbMarkTransferCopied } from "@/lib/transfers-db";

// The customer copied the business's account number or the amount on a transfer (15 Dec 2026). The
// first copy is kept; 10 minutes later, if they still haven't tapped "I've sent it", the owner's phone
// is asked to check the bank (the outbound cron). Nothing is shown to the customer.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { kind?: string; token?: string } | null;
  const kind = body?.kind === "booking" ? "booking" : body?.kind === "link" ? "link" : null;
  const token = String(body?.token ?? "");
  const noStore = { "Cache-Control": "no-store" };
  const valid = kind === "booking" ? /^[0-9a-f]{24}$/.test(token) : kind === "link" ? /^[a-z0-9]{10}$/.test(token) : false;
  if (!kind || !valid) return NextResponse.json({ ok: false }, { status: 404, headers: noStore });
  if (await tooMany(request, "transfer_copied", token)) return NextResponse.json({ ok: false }, { status: 429, headers: noStore });
  const ok = await dbMarkTransferCopied(kind, token);
  return NextResponse.json({ ok }, { headers: noStore });
}
