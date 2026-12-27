import { attachLook, isLookKey } from "@/lib/looks-data";
import { demoOfferBooked, flowOffer, isOfferToken, openOffer } from "@/lib/price-offers-data";
import { cleanZone } from "@/lib/travel";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { bookForTikka, bookTimeV2 } from "@/lib/bookings-data";
import { noteFoundVia } from "@/lib/listing-db";
import { dbBookTimeV2, type BookResult } from "@/lib/bookings-db";
import { firstName, VISITOR_COOKIE } from "@/lib/claim";
import { getBusinessBySlug, isDbId } from "@/lib/data";
import { watParts } from "@/lib/bookings";
import { demoPackageCover, getPackageBooker, isPackageToken } from "@/lib/packages-data";
import { bookableOnline } from "@/lib/page";
import { startDepositCheckout } from "@/lib/deposit-checkout";
import { dbHoldPayFull } from "@/lib/payment-tries";
import { paystackMode } from "@/lib/paystack";
import { sendBookingAlert } from "@/lib/push";
import { trackServer } from "@/lib/analytics-server";
import { EVENTS } from "@/lib/analytics";
import { tooMany } from "@/lib/rate-limit";
import { demoAllowed } from "@/lib/session";
import { typedPhone } from "@/lib/phone";
import { recordReferral } from "@/lib/loyalty-data";

// The booking sheet with choices (docs/OWNER_JOURNEYS.md journeys 2 and 3). Real businesses
// (docs/DB_MOVE.md step 2): rate-limited like /api/book, book_time_v2() prices the picks and works
// out the deposit under a lock, and a deposit goes straight on to Paystack. Demo businesses: the
// demo store, with a pretend deposit and no rate limit (the limiter writes to Supabase).

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    slug?: string;
    serviceId?: string;
    startsAt?: string;
    option?: number;
    /** Per hour or per item: how many. */
    qty?: number;
    people?: number[];
    extras?: number[];
    home?: boolean;
    zone?: string;
    address?: string;
    area?: string;
    answers?: string;
    name?: string;
    phone?: string;
    /** For Paystack's receipt, when the booking takes a deposit. */
    email?: string;
    futureOffers?: boolean;
    /** The customer chose to pay the whole price now instead of the deposit (the server checks it's allowed). */
    payFull?: boolean;
    /** "Book a time to use it": the Tikka's card link. Name and number come from the claim. */
    tikka?: string;
    /** Booking from their package link: name and number come from the package. */
    package?: string;
    /** A price the owner agreed with them (lib/price-offers.ts): the server looks the price up. */
    offer?: string;
    /** Booked from Tikka's listing page (/book/[slug]). */
    via?: string;
    /** A friend's loyalty card link ("Bring a friend"): their card token. */
    ref?: string;
    /** The key of the picture of the look they sent (/api/look). */
    look?: unknown;
    /** Who they want (docs/STAFF_CALENDARS.md); absent: anyone. */
    person?: string;
  } | null;
  if (!body?.slug || !body.serviceId || !body.startsAt || Number.isNaN(Date.parse(body.startsAt))) return fail("not_found", 400);
  const found = await getBusinessBySlug(body.slug);
  if (!found) return fail("not_found", 404);
  const real = isDbId(found.ownerId);
  if (!real && !demoAllowed) return fail("not_found", 404);
  // "Ask for price" services aren't booked online: the customer must know the price first.
  const service = found.business.services.find((s) => s.id === body.serviceId);
  if (!service || !bookableOnline(service)) return fail("not_found", 404);

  const tikka = typeof body.tikka === "string" && /^[\w-]{6,80}$/.test(body.tikka) ? body.tikka : undefined;
  const pack = !tikka && isPackageToken(body.package) ? await getPackageBooker(body.package) : null;
  if (!tikka && body.package) {
    if (!pack || pack.businessId !== found.business.id || pack.service.trim().toLowerCase() !== service.name.trim().toLowerCase()) return fail("not_found", 404);
    if (pack.free < 1) return fail("package_booked");
    if (watParts(new Date(body.startsAt)).day > pack.lastDay) return fail("package_ended");
  }
  const offerToken = !tikka && !pack && isOfferToken(body.offer) ? body.offer : null;
  const opened = offerToken ? await openOffer(offerToken, found.ownerId, found.business) : null;
  const offer = opened && offerToken ? flowOffer(offerToken, opened, found.business) : null;
  if (body.offer && !tikka && !pack && offer?.serviceId !== body.serviceId) return fail("offer_ended");
  // The owner answered a known person: her name and number come from the offer, never the browser.
  const known = offer && opened?.phone && opened.name ? { name: opened.name, phone: opened.phone } : null;
  const name = tikka ? "" : pack ? pack.name : known ? known.name : firstName(String(body.name ?? ""));
  if (!tikka && !name) return fail("bad_name", 400);
  const phone = tikka ? "" : pack ? pack.phone : known ? known.phone : (typedPhone(String(body.phone ?? "")) ?? "");
  if (!tikka && !phone) return fail("bad_phone", 400);
  const nums = (a: unknown) => (Array.isArray(a) ? a.filter((n) => Number.isInteger(n) && n >= 0 && n < 50).slice(0, 20) : undefined);
  const choice = { option: Number.isInteger(body.option) ? body.option : undefined, people: nums(body.people), extras: nums(body.extras), home: !!body.home, zone: body.home ? cleanZone(body.zone) : undefined, qty: Number.isInteger(body.qty) && (body.qty as number) > 0 && (body.qty as number) <= 50 ? body.qty : undefined, ...(offer ? { offer: offer.token } : {}) };
  const startsAt = new Date(body.startsAt).toISOString();
  const address = typeof body.address === "string" ? body.address.slice(0, 120) : undefined;
  const area = typeof body.area === "string" ? body.area.slice(0, 60) : undefined;
  const answers = typeof body.answers === "string" ? body.answers.slice(0, 300) : undefined;

  const personId = typeof body.person === "string" && /^[\w-]{6,60}$/.test(body.person) ? body.person : undefined;
  if (real && personId && !isDbId(personId)) return fail("no_person", 400);

  const ref = !tikka && typeof body.ref === "string" && /^[\w-]{8,40}$/.test(body.ref) ? body.ref : undefined;
  const look = isLookKey(body.look) ? body.look : null;
  if (!real) {
    const covered = !tikka && (await demoPackageCover(found.ownerId, found.business, phone, service.name, startsAt)) !== null;
    const r = await bookTimeV2(body.slug, { serviceId: body.serviceId, startsAt, choice, firstName: name, phone, address, area, answers, tikka, covered, personId, offer: offer ?? undefined });
    if (offerToken && r.kind === "booked" && "token" in r && r.token) demoOfferBooked(found.ownerId, offerToken, r.token);
    if (r.kind === "booked" && ref) await recordReferral(ref, { phone, name });
    if (look && r.kind === "booked" && "token" in r && r.token) await attachLook(r.token, look);
    if ((r.kind === "booked" || r.kind === "already") && "token" in r) return NextResponse.json({ ok: true, token: r.token, already: r.kind === "already" }, { headers: noStore });
    return fail(r.kind);
  }

  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  if ((await tooMany(request, "book", visitorId)) || (await tooMany(request, "book_day", visitorId))) return fail("slow_down", 429);
  const withVisitor = (res: NextResponse) => {
    if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
    return res;
  };

  let r: BookResult;
  if (tikka) {
    // A Tikka booking takes no deposit and keeps the Tikka's own rules, with the choice (book_for_claim_v2()).
    r = await bookForTikka(body.slug, tikka, body.serviceId, startsAt, { choice, answers, personId });
    if (r.kind === "already" && "token" in r) return withVisitor(NextResponse.json({ ok: true, token: r.token, already: true }, { headers: noStore }));
  } else {
    r = await dbBookTimeV2({
      businessId: found.business.id,
      serviceId: body.serviceId,
      startsAt,
      firstName: name,
      phone,
      choice,
      address,
      area,
      answers,
      futureOffers: body.futureOffers === true,
      visitorId,
      mode: paystackMode(),
      personId,
      email: typeof body.email === "string" ? body.email.trim().slice(0, 120) : null,
    });
  }
  // The picture of the look goes on the booking, after the response: it never slows it.
  if (look && "token" in r && r.token && (r.kind === "booked" || r.kind === "pay")) {
    const token = r.token;
    after(() => attachLook(token, look));
  }
  // Booked from Tikka's listing page: note that Tikka found it, after the response (never blocks).
  const bookedId = "id" in r ? r.id : undefined;
  if (body.via === "search" && !tikka && bookedId && isDbId(bookedId) && (r.kind === "booked" || r.kind === "pay")) after(() => noteFoundVia(bookedId));
  // Booked through a friend's loyalty card link: the friend gets a thank-you once this one comes in and pays.
  if (ref && bookedId && isDbId(bookedId) && (r.kind === "booked" || r.kind === "pay")) after(() => recordReferral(ref, { id: bookedId }));
  // A deposit holds the time for 10 minutes: straight on to Paystack (REVENUE_PLAN 5.4).
  if (r.kind === "pay" && "token" in r) {
    const businessId = found.business.id;
    after(() => trackServer(businessId, EVENTS.bookingReceived, { deposit: true }));
    // "Pay it all now": the held deposit becomes the whole price, if this business allows it.
    if (body.payFull === true && !tikka) await dbHoldPayFull(r.token, paystackMode());
    // Paid by transfer to the business (docs/DIRECT_TRANSFERS.md): the pass shows the account and
    // "I've sent it"; nothing goes to Paystack.
    if ("pay_by" in r && r.pay_by === "transfer") return withVisitor(NextResponse.json({ ok: true, token: r.token, transfer: true }, { headers: noStore }));
    const start = await startDepositCheckout(r.token);
    if (start.kind !== "url") return fail(start.kind === "paystack" ? "paystack" : "closed");
    return withVisitor(NextResponse.json({ ok: true, pay: start.url, token: r.token }, { headers: noStore }));
  }
  if (r.kind !== "booked" || !("token" in r)) return fail(r.kind);
  // New booking alert to the owner's phone, after the response: it never slows or blocks the booking.
  const id = r.id;
  if (id && isDbId(id)) after(() => sendBookingAlert(id));
  const businessId = found.business.id;
  after(() => trackServer(businessId, EVENTS.bookingReceived, { tikka: !!tikka }));
  return withVisitor(NextResponse.json({ ok: true, token: r.token }, { headers: noStore }));
}
