import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { dbRecordBookingStart } from "@/lib/booking-starts-db";
import { firstName, VISITOR_COOKIE } from "@/lib/claim";
import { getBusinessBySlug, isDbId, memberBusinessId } from "@/lib/data";
import { tooMany } from "@/lib/rate-limit";
import { getSessionUser } from "@/lib/session";
import { normalizeNgPhone } from "@/lib/setup";

// Continue on "Your details" in the booking sheet (lib/booking-starts.ts): keeps who wanted what, so
// the owner can message them if they don't finish. The sheet never waits for it, and the answer is
// always empty. Real businesses only; the business's own team trying its page doesn't count.
const ok = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { slug?: unknown; serviceId?: unknown; startsAt?: unknown; name?: unknown; phone?: unknown } | null;
  const slug = typeof body?.slug === "string" ? body.slug.toLowerCase() : "";
  const name = firstName(String(body?.name ?? ""));
  const phone = normalizeNgPhone(String(body?.phone ?? ""));
  const at = new Date(typeof body?.startsAt === "string" ? body.startsAt : "");
  if (!/^[a-z0-9-]{2,60}$/.test(slug) || !name || !phone || typeof body?.serviceId !== "string" || !isDbId(body.serviceId) || Number.isNaN(at.getTime())) return ok();

  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const res = ok();
  if (!visitorId) {
    visitorId = randomUUID();
    res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  if (await tooMany(request, "booking_start", visitorId)) return res;
  const found = await getBusinessBySlug(slug).catch(() => null);
  if (!found || !isDbId(found.business.id)) return res;
  const user = await getSessionUser().catch(() => null);
  if (user && (await memberBusinessId(user).catch(() => null)) === found.business.id) return res;
  await dbRecordBookingStart({ businessId: found.business.id, serviceId: body.serviceId, startsAt: at.toISOString(), firstName: name, phone }).catch(() => false);
  return res;
}
