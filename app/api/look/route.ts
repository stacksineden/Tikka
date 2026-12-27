import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { VISITOR_COOKIE } from "@/lib/claim";
import { getBusiness, getBusinessBySlug, isDbId } from "@/lib/data";
import { openLook, stageLook } from "@/lib/looks-data";
import { tooMany } from "@/lib/rate-limit";
import { demoAllowed, getSessionUser } from "@/lib/session";

// A picture of the look (lib/looks-data.ts). POST {slug, photo}: sent while booking, already made small in
// the browser and drawn again here so nothing hidden in it is kept; answers its key, which goes with the
// booking. GET ?b=<booking>: the picture, for the business's own team.

const noStore = { "Cache-Control": "private, no-store" };
const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const MAX_CHARS = 1_400_000;

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CHARS) return say({ ok: false }, 413);
  const body = (await request.json().catch(() => null)) as { slug?: unknown; photo?: unknown } | null;
  const slug = typeof body?.slug === "string" && /^[a-z0-9-]{2,60}$/.test(body.slug) ? body.slug : null;
  const m = typeof body?.photo === "string" ? /^data:image\/(?:webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(body.photo) : null;
  if (!slug || !m) return say({ ok: false }, 400);
  const found = await getBusinessBySlug(slug);
  const real = !!found && isDbId(found.business.id);
  if (!found || (!real && !demoAllowed)) return say({ ok: false }, 404);
  if (real && (await tooMany(request, "look", (await cookies()).get(VISITOR_COOKIE)?.value))) return say({ ok: false }, 429);
  try {
    const sharp = (await import("sharp")).default;
    const photo = await sharp(Buffer.from(m[1], "base64"), { limitInputPixels: 20_000_000 }).rotate().resize({ width: 1200, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const look = await stageLook(found.business.id, photo);
    return look ? say({ ok: true, look }) : say({ ok: false }, 502);
  } catch {
    return say({ ok: false }, 400);
  }
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("b") ?? "";
  const user = /^[\w-]{4,60}$/.test(id) ? await getSessionUser() : null;
  const business = user ? await getBusiness(user) : null;
  const look = business ? await openLook(business.id, id).catch(() => null) : null;
  if (!look) return new NextResponse(null, { status: 404, headers: noStore });
  if ("url" in look) return NextResponse.redirect(look.url, { status: 302, headers: noStore });
  return new NextResponse(new Uint8Array(look.bytes), { headers: { ...noStore, "Content-Type": "image/webp" } });
}
