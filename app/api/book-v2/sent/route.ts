import { NextResponse } from "next/server";
import { after } from "next/server";
import { tooMany } from "@/lib/rate-limit";
import { sendTransferAlert } from "@/lib/push";
import { dbMarkTransferSent } from "@/lib/transfers-db";

// "I've sent it" on a booking pass (docs/DIRECT_TRANSFERS.md): the time stays held until the owner
// answers, and the owner's phone gets "₦X from Ada?" (the first time, or again after Not received).
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: string; kobo?: number | null } | null;
  const token = String(body?.token ?? "");
  const noStore = { "Cache-Control": "no-store" };
  if (!/^[0-9a-f]{24}$/.test(token)) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404, headers: noStore });
  if (await tooMany(request, "transfer_sent", token)) return NextResponse.json({ ok: false, reason: "slow_down" }, { status: 429, headers: noStore });
  // "I sent a different amount": what they say they sent, for the owner to check against their bank.
  const said = body?.kobo == null ? null : Number(body.kobo);
  if (said !== null && (!Number.isInteger(said) || said < 100 || said > 1_000_000_000)) return NextResponse.json({ ok: false, reason: "bad_amount" }, { status: 400, headers: noStore });
  const r = await dbMarkTransferSent(token, said);
  if (r.kind === "sent" && "alert" in r) {
    if (r.alert) after(() => sendTransferAlert("booking", r.id));
    return NextResponse.json({ ok: true }, { headers: noStore });
  }
  return NextResponse.json({ ok: false, reason: r.kind }, { status: 409, headers: noStore });
}
