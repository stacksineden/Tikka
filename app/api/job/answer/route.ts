import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { answerTeamJob } from "@/lib/circle-data";
import { workLink } from "@/lib/pass-job";
import { answerPass } from "@/lib/pass-job-data";
import { sendPassAlert, sendTeamAnswerAlert } from "@/lib/push";
import { tooMany } from "@/lib/rate-limit";

// Yes or no on a job's own link: on a team (lib/circle.ts), or a job passed on (lib/pass-job.ts: a yes
// says where their work is). The lead's phone gets a web
// push. No sign-in: the link is the key. Rate-limited per visitor and IP.

const noStore = { "Cache-Control": "no-store" };
const fail = (reason: string, status = 409) => NextResponse.json({ ok: false, reason }, { status, headers: noStore });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; in?: unknown; link?: unknown; area?: unknown } | null;
  const token = typeof body?.token === "string" && /^[\w-]{10,60}$/.test(body.token) ? body.token : null;
  if (!token || typeof body?.in !== "boolean") return fail("not_found", 400);
  const demo = token.startsWith("demo-");
  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  const fresh = !visitorId;
  visitorId ??= randomUUID();
  if (!demo && (await tooMany(request, "team_answer", visitorId))) return fail("slow_down", 429);

  let r = await answerTeamJob(token, body.in);
  const passed = r.kind === "not_found";
  if (passed) {
    const area = typeof body.area === "string" ? body.area.trim().replace(/\s+/g, " ").slice(0, 60) : "";
    r = await answerPass(token, body.in, typeof body.link === "string" ? workLink(body.link) : null, area);
  }
  if (r.kind !== "answered" && r.kind !== "same") return fail(r.kind);
  const id = r.id;
  if (id && !demo) after(() => (passed ? sendPassAlert(id) : sendTeamAnswerAlert(id)));
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  if (fresh) res.cookies.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
