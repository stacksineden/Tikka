import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { typedPhone } from "@/lib/phone";
import { isOfferToken, offerPrice, sendPriceOffer } from "@/lib/price-offers-data";
import { sendPriceOfferAlert } from "@/lib/push";
import { tooMany } from "@/lib/rate-limit";
import { demoAllowed } from "@/lib/session";

// "Working with a budget?" on the business page (lib/price-offers.ts). First her amount: yes straight away,
// or the owner is asked, then her name, number and day. It never says what the last price is.

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const jar = await cookies();
  let visitor = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitor;
  visitor ??= randomUUID();
  const say = (x: object, status = 200) => {
    const res = NextResponse.json(x, { status, headers: noStore });
    if (fresh) res.cookies.set(VISITOR_COOKIE, visitor!, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
    return res;
  };
  // Not in development: the limiter writes to the live database.
  if (!demoAllowed && (await tooMany(request, "price_offer", visitor))) return say({ kind: "slow_down" }, 429);

  if (isOfferToken(body?.token)) {
    const phone = typedPhone(String(body.phone ?? ""));
    if (!phone) return say({ kind: "bad_phone" }, 400);
    const day = typeof body.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day) && !Number.isNaN(Date.parse(body.day)) ? body.day : undefined;
    const r = await sendPriceOffer(body.token, visitor, { name: String(body.name ?? "").slice(0, 30), phone, day });
    if (!r.ok) return say({ kind: r.reason }, 409);
    const id = r.id;
    if (id) after(() => sendPriceOfferAlert(id));
    return say({ kind: "sent" });
  }
  const slug = typeof body?.slug === "string" && /^[a-z0-9-]{2,60}$/.test(body.slug) ? body.slug : null;
  if (!slug) return say({ kind: "not_found" }, 400);
  return say(await offerPrice(slug, String(body?.service ?? "").slice(0, 80), body?.option ? String(body.option).slice(0, 60) : undefined, Number(body?.naira), visitor));
}
