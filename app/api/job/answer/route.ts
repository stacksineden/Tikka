import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { answerTeamJob } from "@/lib/circle-data";
import { sendTeamAnswerAlert } from "@/lib/push";
import { tooMany } from "@/lib/rate-limit";

// I'm in, or I can't make it, on a team job's own link (lib/circle.ts). The lead's phone gets a web
// push. No sign-in: the link is the key. Rate-limited per visitor and IP.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; in?: unknown } | null;
  const token = typeof body?.token === "string" && /^[\w-]{10,60}$/.test(body.token) ? body.token : null;
  if (!token || typeof body?.in !== "boolean") return fail("not_found", 400);
  const demo = token.startsWith("demo-");
  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  if (!demo && (await tooMany(request, "team_answer", visitorId))) return fail("slow_down", 429);

  const r = await answerTeamJob(token, body.in);
  if (r.kind !== "answered" && r.kind !== "same") return fail(r.kind);
  const id = r.id;
  if (id && !demo) after(() => sendTeamAnswerAlert(id));
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
