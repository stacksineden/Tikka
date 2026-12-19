import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { sendQuoteRequestAlert } from "@/lib/push";
import { requestQuote } from "@/lib/quote-requests-data";
import { tooMany } from "@/lib/rate-limit";
import { normalizeNgPhone } from "@/lib/setup";

// A bride asks for a quote from the business page (lib/quote-requests.ts). It lands in the owner's
// Quotes and their phone gets a web push. Rate-limited per visitor and IP.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const slug = typeof body?.slug === "string" && /^[a-z0-9-]{2,60}$/.test(body.slug) ? body.slug : null;
  const service = typeof body?.service === "string" ? body.service.slice(0, 80) : "";
  if (!slug || !service) return fail("not_found", 400);
  const phone = normalizeNgPhone(String(body?.phone ?? ""));
  if (!phone) return fail("bad_phone", 400);
  const people = body?.people === undefined || body.people === null || body.people === "" ? undefined : Number(body.people);

  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  if (await tooMany(request, "quote_request", visitorId)) return fail("slow_down", 429);

  const r = await requestQuote(slug, {
    service,
    firstName: String(body?.firstName ?? "").slice(0, 30),
    phone,
    day: typeof body?.day === "string" && body.day ? body.day.slice(0, 10) : undefined,
    place: typeof body?.place === "string" ? body.place.slice(0, 120) : undefined,
    people: people === undefined || Number.isNaN(people) ? undefined : Math.round(people),
    note: typeof body?.note === "string" ? body.note.slice(0, 300) : undefined,
  });
  if (r.kind !== "sent") return fail(r.kind);
  const id = r.id;
  if (r.live && !r.again) after(() => sendQuoteRequestAlert(id));
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
