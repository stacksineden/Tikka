import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { getBusinessBySlug, memberBusinessId } from "@/lib/data";
import { isVisitSource } from "@/lib/page-visits";
import { recordPageVisit } from "@/lib/page-visits-data";
import { tooMany } from "@/lib/rate-limit";
import { getSessionUser } from "@/lib/session";

// A business page's visit beacon (20261227110000_page_visits.sql): sent by the page after it loads,
// so link previews and most bots don't count. One visit per visitor per day; the business's own
// team doesn't count. The visitor id is hashed here, so the database never holds the cookie.
const ok = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { slug?: unknown; src?: unknown } | null;
  const slug = typeof body?.slug === "string" ? body.slug.toLowerCase() : "";
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return ok();
  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  const res = ok();
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  if (await tooMany(request, "page_view", visitorId)) return res;

  const found = await getBusinessBySlug(slug).catch(() => null);
  if (!found) return res;
  // The owner and staff opening their own page aren't visitors.
  const user = await getSessionUser().catch(() => null);
  if (user && (await memberBusinessId(user).catch(() => null)) === found.ownerId) return res;
  if (user && found.business.id && (await memberBusinessId(user).catch(() => null)) === found.business.id) return res;

  const salt = process.env.SUPABASE_SECRET_KEY ?? "tikka-dev";
  const hash = createHash("sha256").update(`tikka-visit:${salt}:${found.business.id}:${visitorId}`).digest("base64url").slice(0, 32);
  const source = isVisitSource(body?.src) ? body.src : "direct";
  await recordPageVisit(found.ownerId, found.business.id, hash, source).catch(() => false);
  return res;
}
