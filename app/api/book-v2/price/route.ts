import { flowOffer, isOfferToken, openOffer } from "@/lib/price-offers-data";
import { cleanZone } from "@/lib/travel";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { demoPaysInFull } from "@/lib/bookings-data";
import { demoPackageCover, getPackageBooker, isPackageToken } from "@/lib/packages-data";
import { dbPriceBooking } from "@/lib/bookings-db";
import { dbDepositFeePreview } from "@/lib/customer-fee-db";
import { dbFullPayKobo } from "@/lib/payment-tries";
import { VISITOR_COOKIE } from "@/lib/claim";
import { getBusinessBySlug, isDbId } from "@/lib/data";
import { paystackMode } from "@/lib/paystack";
import { tooMany } from "@/lib/rate-limit";
import { demoAllowed } from "@/lib/session";
import { typedPhone } from "@/lib/phone";

// What the booking sheet shows before Book or Pay, for real businesses (docs/DB_MOVE.md step 2):
// price_booking() works out the total and deposit with the same sums book_time_v2() charges.
// When this business's customers pay the fee (lib/fees.ts), it adds the booking fee they pay on top of
// the deposit, as the checkout will charge it. Amounts only, never anyone's booking. The demo prices in the browser (lib/booking-price.ts).
// With the customer's number (once typed) it also says whether they pay in full because they missed
// bookings here before (no-show protection); that call is rate-limited like booking itself, since
// it tells something about a number. Demo businesses answer only that.

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { slug?: string; serviceId?: string; option?: number; people?: number[]; extras?: number[]; home?: boolean; zone?: string; qty?: number; phone?: string; startsAt?: string; package?: string; offer?: string } | null;
  if (!body?.slug || !body.serviceId) return NextResponse.json({ price: null }, { status: 400, headers: noStore });
  const found = await getBusinessBySlug(body.slug);
  if (!found) return NextResponse.json({ price: null }, { status: 404, headers: noStore });
  // Booking from their package link: the number stays here.
  const pack = isPackageToken(body.package) ? await getPackageBooker(body.package) : null;
  // Their agreed price, and their number if the owner has it: both stay here.
  const opened = !pack && isOfferToken(body.offer) ? await openOffer(body.offer, found.ownerId, found.business) : null;
  const offer = opened && flowOffer(String(body.offer), opened, found.business)?.serviceId === body.serviceId ? String(body.offer) : null;
  const phone = offer && opened?.phone ? opened.phone : pack && pack.businessId === found.business.id ? pack.phone : typeof body.phone === "string" ? typedPhone(body.phone) : null;
  const startsAt = typeof body.startsAt === "string" && !Number.isNaN(Date.parse(body.startsAt)) ? new Date(body.startsAt).toISOString() : null;
  if (phone) {
    const visitor = (await cookies()).get(VISITOR_COOKIE)?.value ?? randomUUID();
    if (isDbId(found.ownerId) && (await tooMany(request, "book_price", visitor))) return NextResponse.json({ price: null }, { status: 429, headers: noStore });
  }
  if (!isDbId(found.ownerId)) {
    if (!demoAllowed) return NextResponse.json({ price: null }, { status: 404, headers: noStore });
    const svc = found.business.services.find((s) => s.id === body.serviceId);
    const cover = phone && svc ? await demoPackageCover(found.ownerId, found.business, phone, svc.name, startsAt ?? new Date().toISOString()) : null;
    return NextResponse.json({ price: null, full: phone && cover === null ? await demoPaysInFull(body.slug, phone) : false, packageKobo: cover ?? undefined }, { headers: noStore });
  }
  const nums = (a: unknown) => (Array.isArray(a) ? a.filter((n) => Number.isInteger(n) && n >= 0 && n < 50).slice(0, 20) : undefined);
  const price = await dbPriceBooking(
    found.business.id,
    body.serviceId,
    { option: Number.isInteger(body.option) ? body.option : undefined, people: nums(body.people), extras: nums(body.extras), home: !!body.home, zone: body.home ? cleanZone(body.zone) : undefined, qty: Number.isInteger(body.qty) && (body.qty as number) > 0 && (body.qty as number) <= 50 ? body.qty : undefined, ...(offer ? { offer } : {}) },
    paystackMode(),
    phone,
    startsAt,
  );
  if (!price) return NextResponse.json({ price }, { status: 404, headers: noStore });
  // A transfer goes straight to the business: no service fee on it (docs/DIRECT_TRANSFERS.md).
  const transfer = price.payBy === "transfer";
  const fee = transfer ? 0 : await dbDepositFeePreview(found.business.id, price.depositKobo);
  // "Pay it all now": offered when there's a deposit below the price and the price fits the business's maximum.
  const fullKobo = price.depositKobo > 0 && !price.full && price.depositKobo < price.totalKobo ? await dbFullPayKobo(found.business.id, body.serviceId, price.totalKobo, paystackMode()) : 0;
  const fullFeeKobo = fullKobo > 0 && !transfer ? await dbDepositFeePreview(found.business.id, fullKobo) : 0;
  return NextResponse.json({ price: { ...price, feeKobo: fee, fullKobo, fullFeeKobo } }, { headers: noStore });
}
