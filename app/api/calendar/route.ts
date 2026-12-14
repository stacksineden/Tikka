import { dropOpensIcs, icsFileName } from "@/lib/calendar";
import { getPublicDrop } from "@/lib/data";
import { siteUrl } from "@/lib/supabase/env";

// "Add to calendar" for a drop that opens later: /api/calendar?b=<business>&d=<drop>.
// Only the drop's public details (name, business, opening time); nothing about anyone.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const b = q.get("b") ?? "";
  const d = q.get("d") ?? "";
  if (!b || !d) return new Response("Not found", { status: 404 });
  const found = await getPublicDrop(b, d);
  if (!found || found.drop.status !== "scheduled") return new Response("Not found", { status: 404 });
  const url = `${siteUrl()}/d/${found.business.slug}/${found.drop.slug}`;
  const body = dropOpensIcs({ id: found.drop.id, business: found.business.name, drop: found.drop.name, startsAt: found.drop.startsAt, url });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${icsFileName(found.drop.slug)}"`,
      "Cache-Control": "public, max-age=300",
    },
  });
}
