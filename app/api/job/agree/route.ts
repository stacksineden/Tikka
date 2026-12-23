import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { answerPassOffer } from "@/lib/pass-job-data";
import { sendBookingAlert, sendPassAlert } from "@/lib/push";
import { tooMany } from "@/lib/rate-limit";

// The customer's answer to "Ada can do it for you" on their booking pass (lib/pass-job.ts): yes moves
// the booking, no leaves it. The pass link is the key. Rate-limited per visitor and IP.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; yes?: unknown } | null;
  const token = typeof body?.token === "string" && /^[\w-]{8,64}$/.test(body.token) ? body.token : null;
  if (!token || typeof body?.yes !== "boolean") return fail("not_found", 400);
  const visitorId = (await cookies()).get(VISITOR_COOKIE)?.value ?? randomUUID();
  if (process.env.NODE_ENV === "production" && (await tooMany(request, "team_answer", visitorId))) return fail("slow_down", 429);

  const r = await answerPassOffer(token, body.yes);
  if (r.kind !== "moved" && r.kind !== "refused") return fail(r.kind);
  const { id, newBooking } = r;
  // The owner passing it, and the new person if it's on their Tikka calendar.
  if (id) after(() => Promise.all([sendPassAlert(id), newBooking ? sendBookingAlert(newBooking) : null]));
  return NextResponse.json({ ok: true }, { headers: noStore });
}
