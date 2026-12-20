import { cardImage } from "@/lib/og-art";

// DEV ONLY: the share image of a revealed card (The Print) from sample data. ?tier=rare shows an
// older tiered card; otherwise a named one-reward card.
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const tier = new URL(request.url).searchParams.get("tier");
  return cardImage({
    tier: tier === "rare" || tier === "legendary" ? tier : "thank_you",
    name: tier ? undefined : "Bridal VIP",
    brandColor: "#C2185B",
    reward: tier ? "₦5,000 off soft glam" : "Free lashes with your bridal glam",
    serial: "0007",
    total: 50,
    claimer: "Adaeze",
    expiresAt: "2027-01-03T22:59:00Z",
    businessName: "Glow Studio by Adaeze",
    codePrefix: "GS",
    where: "Lekki, Lagos",
    getYours: "usetikka.com/d/glowstudio/bridal",
  });
}
