import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { buyPackage } from "@/lib/packages-data";
import { tooMany } from "@/lib/rate-limit";
import { normalizeNgPhone } from "@/lib/setup";

// A customer buys a prepaid package on the business page (lib/packages.ts): it makes their package
// page, /pk/[token], where they pay. The server reads the price; the browser only says which one.
// Rate-limited per visitor and IP.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const slug = typeof body?.slug === "string" && /^[a-z0-9-]{2,60}$/.test(body.slug) ? body.slug : null;
  const offer = typeof body?.offer === "string" && /^[\w-]{8,40}$/.test(body.offer) ? body.offer : null;
  if (!slug || !offer) return fail("not_found", 400);
  const name = String(body?.name ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
  if (name.length < 2) return fail("bad_name", 400);
  const phone = normalizeNgPhone(String(body?.phone ?? ""));
  if (!phone) return fail("bad_phone", 400);

  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  if (await tooMany(request, "package_buy", visitorId)) return fail("slow_down", 429);

  const r = await buyPackage(slug, offer, { name, phone });
  if (r.kind !== "sold" || !r.token) return fail(r.kind === "sold" ? "error" : r.kind);
  const res = NextResponse.json({ ok: true, token: r.token }, { headers: noStore });
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
