import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { CIRCLE_LIMITS } from "@/lib/circle";
import { joinCircle } from "@/lib/circle-data";
import { VISITOR_COOKIE } from "@/lib/claim";
import { phoneKey } from "@/lib/clients";
import { getBusiness, isDbId } from "@/lib/data";
import { sendCircleJoinedAlert } from "@/lib/push";
import { tooMany } from "@/lib/rate-limit";
import { getOwnerUser } from "@/lib/session";

// Joining a circle from its link (lib/circle.ts). No sign-in needed; an owner signed in to their own
// business is connected to it. A number that's already in answers the same, so it never says who's in.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });
const clean = (s: unknown, max: number) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, max) : "");

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const token = typeof body?.token === "string" && /^[\w-]{10,60}$/.test(body.token) ? body.token : null;
  if (!body || !token) return fail("not_found", 400);
  const name = clean(body.name, CIRCLE_LIMITS.name);
  const does = clean(body.does, CIRCLE_LIMITS.does);
  const phone = typeof body.phone === "string" ? phoneKey(body.phone) : null;
  if (name.length < 2) return fail("bad_name", 400);
  if (does.length < 2) return fail("bad_does", 400);
  if (!phone) return fail("bad_phone", 400);
  const demo = token.startsWith("demo-");
  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  if (!demo && (await tooMany(request, "circle_join", visitorId))) return fail("slow_down", 429);

  const user = await getOwnerUser().catch(() => null);
  const mine = user && isDbId(user.id) ? await getBusiness(user).catch(() => null) : null;
  const r = await joinCircle(token, { name, does, phone }, mine);
  if (r.kind !== "joined") return fail(r.kind);
  const id = r.id;
  if (id && !demo) after(() => sendCircleJoinedAlert(id));
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
