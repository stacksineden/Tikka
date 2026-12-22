import type { NextRequest } from "next/server";
import { getBusiness, getBusinessReviews, leadsNow } from "@/lib/data";
import { pageStyle, whereLine } from "@/lib/page";
import { plusUnlocked } from "@/lib/plus";
import { readyPostImage, type ReadyPost } from "@/lib/post-art";
import { coverPhoto, postReviews, postServices, quoteText, reviewerName, serviceDetail, servicePhoto, servicePrice, workPhotos, type PostKind, POST_KINDS } from "@/lib/ready-posts";
import { getOwnerUser } from "@/lib/session";
import { getSparkFacts } from "@/lib/spark-data";
import { freeWeek } from "@/lib/spark";

// A ready post (Tikka Plus): the owner's own business only, drawn from their own services, reviews,
// free times and work photos. ?k=service|free|review|before_after&f=status|square
// &s=<service id> &r=<review id> &p=<photo id> &b1=<before photo id>&b2=<after photo id>
// &w=preview (about 360px wide) &download=1. Photos are only ever picked by id from their own work,
// except a before and after's: POST the same fields as a form with `before` and/or `after` photos from
// the owner's phone (before photos rarely go on a page). Those are drawn into this picture and thrown
// away: nothing is stored.

const notFound = () => new Response("Not found", { status: 404 });
/** A phone photo arrives already made small (at most 1600px, components/posts/ReadyPosts.tsx). */
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

export async function GET(request: NextRequest) {
  return draw(request, request.nextUrl.searchParams, {});
}

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  if (!form) return new Response("Bad request", { status: 400 });
  const sp = new URLSearchParams();
  const phone: { before?: Buffer; after?: Buffer } = {};
  for (const [k, v] of form) {
    if (typeof v === "string") sp.set(k, v);
    else if ((k === "before" || k === "after") && v.size > 0) {
      if (v.size > MAX_PHOTO_BYTES) return new Response("That photo is too big", { status: 413 });
      phone[k] = Buffer.from(await v.arrayBuffer());
    }
  }
  if (sp.get("k") !== "before_after" || (!phone.before && !phone.after)) return new Response("Bad request", { status: 400 });
  return draw(request, sp, phone);
}

async function draw(request: NextRequest, sp: URLSearchParams, phone: { before?: Buffer; after?: Buffer }) {
  const user = await getOwnerUser();
  if (!user) return notFound();
  const b = await getBusiness(user);
  if (!b || !plusUnlocked(b)) return notFound();
  const kind = sp.get("k") as PostKind;
  if (!POST_KINDS.includes(kind)) return notFound();
  const layout = sp.get("f") === "square" ? "square" : "status";
  const photos = workPhotos(b);
  const byId = (id: string | null) => (id ? photos.find((p) => p.id === id)?.url : undefined);
  const abs = (u: string | undefined) => (u && u.startsWith("/") ? new URL(u, request.url).toString() : u);

  let post: ReadyPost | null = null;
  if (kind === "service") {
    const services = postServices(b);
    const s = services.find((x) => x.id === sp.get("s")) ?? services[0];
    if (!s) return notFound();
    const photo = byId(sp.get("p")) ?? servicePhoto(b, s);
    post = photo
      ? { kind: "service", service: s.name, price: servicePrice(s), detail: serviceDetail(s, b), photo: abs(photo)! }
      : { kind: "service", service: s.name, price: servicePrice(s), detail: serviceDetail(s, b), photo: "" };
  } else if (kind === "free") {
    const facts = await getSparkFacts(user, b, await leadsNow(user));
    post = { kind: "free", days: freeWeek(facts), photo: abs(byId(sp.get("p")) ?? coverPhoto(b)) };
  } else if (kind === "review") {
    const reviews = postReviews(await getBusinessReviews(user.id, { ownerView: true }).catch(() => []));
    const r = reviews.find((x) => x.id === sp.get("r")) ?? reviews[0];
    if (!r) return notFound();
    const s = postServices(b).find((x) => x.name.trim().toLowerCase() === r.dropName.trim().toLowerCase());
    post = { kind: "review", text: quoteText(r.text ?? ""), who: reviewerName(r), service: r.dropName, photo: abs(byId(sp.get("p")) ?? servicePhoto(b, s)) };
  } else {
    const before = phone.before ?? abs(byId(sp.get("b1")));
    const after = phone.after ?? abs(byId(sp.get("b2")));
    const services = postServices(b);
    const s = services.find((x) => x.id === sp.get("s")) ?? services[0];
    if (!before || !after || !s) return notFound();
    post = { kind: "before_after", service: s.name, price: servicePrice(s), before, after };
  }
  // Not a photo sharp can read: say so instead of drawing an empty frame.
  if (phone.before || phone.after) {
    const sharp = (await import("sharp")).default;
    for (const buf of [phone.before, phone.after]) {
      if (buf && !(await sharp(buf).metadata().then((m) => !!m.width).catch(() => false))) return new Response("Not a photo", { status: 415 });
    }
  }
  return readyPostImage(post, { name: b.name, slug: b.slug, brandColor: b.brandColor, onBrandColor: b.onBrandColor, where: whereLine(b), style: pageStyle(b) }, layout, {
    preview: sp.get("w") === "preview",
    download: sp.get("download") ? `${b.slug}-${kind.replace("_", "-")}-${layout}.jpg` : undefined,
  });
}
