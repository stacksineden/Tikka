import { getBusinessBySlug } from "@/lib/data";
import { smallOf } from "@/lib/media-path";
import { cardImage } from "@/lib/og-art";

// DEV ONLY: the share image of a revealed card (The Print) from sample data. ?tier=rare shows an
// older tiered card; otherwise a named one-reward card. ?b=<slug> uses that business's name,
// colour, logo and photos (?b=imole-studio&nophoto=1 for the engraved front).
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const q = new URL(request.url).searchParams;
  const tier = q.get("tier");
  const biz = q.get("b") ? (await getBusinessBySlug(q.get("b")!))?.business : undefined;
  const work = (biz?.portfolio ?? []).filter((p) => p.kind !== "video" && p.url && p.thumbUrl).slice(0, 4);
  const photo = q.get("nophoto") ? undefined : work[0] ? (smallOf(work[0].url) ?? work[0].url) : undefined;
  return cardImage({
    tier: tier === "rare" || tier === "legendary" ? tier : "thank_you",
    name: tier ? undefined : "Bridal VIP",
    brandColor: biz?.brandColor ?? "#C2185B",
    reward: tier ? "₦5,000 off soft glam" : "Free lashes with your bridal glam",
    serial: "0007 / 50",
    total: 50,
    claimer: "Adaeze",
    expiresAt: "2027-01-03T22:59:00Z",
    businessName: biz?.name ?? "Glow Studio by Adaeze",
    codePrefix: biz?.codePrefix ?? "GS",
    where: biz ? [biz.area, biz.city].filter(Boolean).join(", ") : "Lekki, Lagos",
    getYours: "usetikka.com/d/glowstudio/bridal",
    photo,
    sheet: photo ? work.slice(1, 4).map((p) => p.thumbUrl) : [],
    logo: biz?.logoUrl,
    category: biz?.category,
  });
}
