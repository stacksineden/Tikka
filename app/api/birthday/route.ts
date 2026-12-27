import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { birthdayReward, daysText } from "@/lib/birthdays";
import { birthdayPage, joinBirthday, joinFromPass, type JoinResult } from "@/lib/birthdays-data";
import { VISITOR_COOKIE } from "@/lib/claim";
import { isDbId } from "@/lib/data";
import { typedPhone } from "@/lib/phone";
import { tooMany } from "@/lib/rate-limit";
import { watParts } from "@/lib/bookings";

// Adding a birthday (lib/birthdays.ts): from a business's link ({slug, name, phone, birthday}), or from
// a booking pass ({pass, birthday}), whose booking says who they are. The answer is the same whether or
// not the number is a customer already.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const birthday = typeof body?.birthday === "string" ? body.birthday.slice(0, 5) : "";
  const pass = typeof body?.pass === "string" && /^[0-9a-z_-]{8,64}$/i.test(body.pass) ? body.pass : null;
  const slug = typeof body?.slug === "string" && /^[a-z0-9-]{2,60}$/.test(body.slug) ? body.slug : null;
  if (!body || (!pass && !slug)) return fail("closed", 400);

  const page = slug ? await birthdayPage(slug) : null;
  if (!pass && !page) return fail("closed", 404);
  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  const demo = !!page && !isDbId(page.business.id);
  if (!demo && (await tooMany(request, "birthday_join", visitorId))) return fail("slow_down", 429);

  let r: JoinResult;
  if (pass) r = await joinFromPass(pass, birthday);
  else {
    const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ").slice(0, 30) : "";
    const phone = typeof body.phone === "string" ? typedPhone(body.phone) : null;
    if (name.length < 2) return fail("bad_name", 400);
    if (!phone) return fail("bad_phone", 400);
    r = await joinBirthday({ businessId: page!.business.id, ownerId: page!.ownerId }, { name, phone, birthday });
  }
  if (r.kind !== "saved") return fail(r.kind);
  const now = new Date();
  const reward = birthdayReward({ birthday, birthdayPromise: r.gift, birthdayJoinedAt: now.toISOString() }, null, watParts(now).day);
  const res = NextResponse.json({ ok: true, label: reward?.label ?? "", when: reward ? daysText(reward) : "" }, { headers: noStore });
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
