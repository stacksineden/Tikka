import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SoloCard } from "@/components/tikka/SoloCard";
import { TikkaPack } from "@/components/tikka/TikkaPack";
import type { CardFace, CardReveal } from "@/components/tikka/TikkaCard";
import { counterLink } from "@/lib/codes";
import { qrSvg } from "@/lib/qr";

// DEV ONLY: The Print (docs/REWARD_CARD.md), every card background with a light and a dark brand
// colour, the front and the back, a named one-reward card and an older tiered one.

const BASE: CardFace = {
  name: "Glow Studio by Adaeze",
  initials: "GS",
  category: "Makeup",
  area: "Lekki",
  city: "Lagos",
  brandColor: "#C2185B",
  onBrandColor: "#FFFFFF",
};

const FACES: { label: string; face: CardFace }[] = [
  { label: "Colour, dark brand", face: BASE },
  { label: "Colour, light brand", face: { ...BASE, name: "Ọlá Lashes", initials: "OL", category: "Lashes & brows", brandColor: "#F4D35E", onBrandColor: "#1B1440" } },
  { label: "Pattern", face: { ...BASE, name: "Imọlẹ Studio", initials: "IS", category: "Photography", brandColor: "#1F6F5C", background: { type: "pattern", pattern: "sparks" } } },
  { label: "Photo", face: { ...BASE, name: "Maril Kay Beauty", initials: "MK", background: { type: "photo", url: "/landing/maril-kay-drop.jpg" } } },
];

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Cards />
    </Suspense>
  );
}

async function Cards() {
  await connection();
  const qr = await qrSvg(counterLink("GS-7X4QP", "http://localhost:3001"));
  const named: CardReveal = {
    tier: "thank_you",
    name: "Bridal VIP",
    reward: "Free lashes with your bridal glam",
    terms: "When you book bridal makeup",
    code: "GS-7X4QP",
    expiry: "3 Jan",
    serial: "0007",
    claimer: "Adaeze",
    qr,
  };
  const tiered: CardReveal = { ...named, name: undefined, tier: "rare", reward: "₦5,000 off soft glam", terms: undefined };
  return (
    <main className="min-h-dvh bg-night px-4 py-6 text-on-night" data-theme="light">
      <h1 className="text-heading mb-4">The Print</h1>
      <div className="grid gap-8">
        {FACES.map(({ label, face }, i) => (
          <section key={label}>
            <h2 className="text-label mb-2 text-on-night-muted">{label}</h2>
            <div className="flex flex-wrap gap-4">
              <div data-theme="light" className="relative h-[430px] w-[300px] shrink-0 [&_.tk-pack]:!left-0 [&_.tk-pack]:!top-0">
                <TikkaPack
                  as="div"
                  businessName={face.name}
                  initials={face.initials}
                  brandColor={face.brandColor}
                  onBrandColor={face.onBrandColor}
                  city={face.city}
                  total={50}
                  contents={{ legendary: 0, rare: 0, thankYou: 50 }}
                  items={[{ tier: "thank_you", reward: "Free lashes with your bridal glam", count: 50 }]}
                  meta={`${face.category} · ${face.area}, ${face.city}`}
                  verified
                />
              </div>
              <SoloCard label="front" face={face} total={50} />
              <SoloCard label="back" flipped face={face} total={50} reveal={i === 1 ? tiered : named} />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
