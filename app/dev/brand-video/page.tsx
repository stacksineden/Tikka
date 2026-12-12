import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { notFound } from "next/navigation";
import { Spark, Tick } from "@/components/tikka/glyphs";
import { SoloCard } from "@/components/tikka/SoloCard";
import type { CardFace, CardReveal } from "@/components/tikka/TikkaCard";
import { TikkaPack } from "@/components/tikka/TikkaPack";
import { qrSvg } from "@/lib/qr";
import "../explainer/explainer.css";
import "../status-video/status-video.css";
import "./brand-video.css";

// DEV ONLY: the brand video (11 Dec 2026), 9:16 and 59 seconds, for Tikka's status and for partners to
// share. Pain first (rent, fuel and salaries don't care if the chair is empty; views but nobody comes in;
// the money that leaks: "how much?" then gone, the no-show, the fake alert), then the three fixes in
// order of what they do for the owner: DROPS bring new customers in, BOOKINGS make them show up and pay
// first, the LOYALTY CARD brings them back. Proof from one real makeup artist's drop (the numbers on
// /app/plus). Render with
//   node scripts/render-explainer.cjs tikka-brand-silent.mp4 --url "http://localhost:3000/dev/brand-video?code=ada"
//   python3 scripts/brand-video-sfx.py sfx.wav
// then mix (docs/BRAND_VIDEO.md). ?code= puts a partner's referral code on the end card. Cue times in the
// sound script follow the scene times here: change both together.

export const metadata: Metadata = { title: "Brand video", robots: { index: false, follow: false } };

const LENGTH = 59;
const IMG = "/dev/explainer";
const SCR = "/dev/explainer/screens";

const FACE: CardFace = {
  name: "Bisi Glam Studio",
  initials: "BG",
  category: "Makeup artist",
  area: "Bodija",
  city: "Ibadan",
  brandColor: "#9C3B5C",
  onBrandColor: "#FFFFFF",
  verified: true,
  rating: 4.9,
  reviewCount: 86,
  tagline: "Soft glam, bridal and owambe faces.",
  background: { type: "photo", url: `${IMG}/chair.webp` },
};
/* What's inside, as the live wrapper lists it (the business's own wrapper, as on the claim page). */
const ITEMS = [
  { tier: "legendary" as const, count: 2, reward: "Free soft glam" },
  { tier: "rare" as const, count: 8, reward: "20% off any service" },
  { tier: "thank_you" as const, count: 40, reward: "Free lash fix" },
];
const RARE: CardReveal = { tier: "rare", reward: "20% off any service", code: "BG-7X4QP", expiry: "Sun 21 Dec", serial: "0412", claimer: "Adaeze" };

const EASE = "cubic-bezier(.2,.8,.2,1)";
const enter = (name: string, start: number, dur = 0.5, ease = EASE): CSSProperties => ({ animation: `${name} ${dur}s ${ease} ${start}s both` });
const during = (start: number, end: number, fade = 0.3): CSSProperties => ({ animation: `xvIn ${fade}s linear ${start}s both, xvOut ${fade}s linear ${end - fade}s forwards` });
const floatIn = (start: number, name = "xvPop", dur = 0.45): CSSProperties => ({ animation: `${name} ${dur}s ${EASE} ${start}s both, svFloat 3.2s ease-in-out ${start + dur}s infinite` });

function At({ style, children, className = "" }: { style?: CSSProperties; children?: ReactNode; className?: string }) {
  return (
    <div className={className} style={style}>
      {children}
    </div>
  );
}
function Scene({ start, end, fade = 0.3, children }: { start: number; end: number; fade?: number; children: ReactNode }) {
  return <section style={{ position: "absolute", inset: 0, ...during(start, end, fade) }}>{children}</section>;
}
/** Words on screen, word by word. `hot` words (by index) in the danger or brand colour. */
function Say({ top, at, words, night = false, size, hot = [], hotColor = "var(--danger)" }: { top: number; at: number; words: string; night?: boolean; size?: number; hot?: number[]; hotColor?: string }) {
  return (
    <div className={`sv-say ${night ? "sv-say-night" : ""}`} style={{ top, ...(size ? { fontSize: size, lineHeight: `${size + 6}px` } : {}) }}>
      {words.split(" ").map((w, i) => (
        <span key={i} style={{ display: "inline-block", marginRight: "0.26em", color: hot.includes(i) ? hotColor : undefined, ...enter("xvWord", at + i * 0.08, 0.4) }}>
          {w}
        </span>
      ))}
    </div>
  );
}
function Face({ src, size, x, y, style }: { src: string; size: number; x: number; y: number; style?: CSSProperties }) {
  return (
    <div className="sv-face" style={{ width: size, height: size, left: x - size / 2, top: y - size / 2, ...style }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${IMG}/${src}`} alt="" />
    </div>
  );
}

/* The platforms' own marks in their own colours (not Tikka colours), as in the status video. */
const PATHS = {
  instagram:
    "M7.03.084c-1.277.06-2.149.264-2.911.563-.789.308-1.458.72-2.123 1.388S.92 3.373.616 4.163c-.296.764-.496 1.636-.552 2.914C.008 8.354-.005 8.765.001 12.024c.006 3.258.021 3.667.083 4.947.061 1.277.264 2.148.563 2.911.308.789.72 1.457 1.388 2.123.668.665 1.337 1.074 2.129 1.38.763.295 1.636.496 2.913.552 1.277.056 1.688.069 4.946.063 3.258-.006 3.668-.021 4.948-.081 1.28-.061 2.147-.265 2.91-.563.789-.309 1.458-.72 2.123-1.388.665-.668 1.075-1.338 1.38-2.128.296-.764.497-1.636.552-2.913.056-1.281.069-1.69.063-4.948-.006-3.258-.021-3.667-.082-4.947-.06-1.28-.264-2.149-.563-2.912-.308-.789-.72-1.457-1.388-2.123C21.298 1.33 20.628.921 19.838.617 19.074.321 18.202.12 16.924.065 15.647.009 15.236-.005 11.977.001 8.718.008 8.31.022 7.03.084m.14 21.693c-1.17-.051-1.805-.245-2.229-.408-.56-.216-.96-.477-1.382-.895-.422-.418-.681-.819-.9-1.378-.164-.423-.362-1.058-.417-2.228-.06-1.265-.072-1.644-.079-4.848-.007-3.204.005-3.583.061-4.848.05-1.169.246-1.805.408-2.228.216-.561.476-.96.895-1.382.419-.422.818-.681 1.378-.9.423-.165 1.058-.361 2.227-.417 1.266-.06 1.645-.072 4.848-.079 3.203-.007 3.584.005 4.85.061 1.169.051 1.805.244 2.228.408.561.216.96.475 1.382.895.422.419.682.818.9 1.379.166.422.362 1.056.417 2.226.06 1.266.074 1.645.08 4.848.006 3.203-.006 3.584-.061 4.848-.051 1.17-.245 1.806-.408 2.23-.216.56-.476.96-.895 1.381-.419.421-.818.681-1.378.9-.423.165-1.058.362-2.226.417-1.266.06-1.645.072-4.85.079-3.204.007-3.582-.006-4.848-.061M16.953 5.586a1.44 1.44 0 1 0 1.437-1.442 1.44 1.44 0 0 0-1.437 1.442M5.839 12.012a6.162 6.162 0 1 0 12.323-.024 6.162 6.162 0 0 0-12.323.024M8 12.008A4 4 0 1 1 12.008 16 4 4 0 0 1 8 12.008",
  tiktok:
    "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
  whatsapp:
    "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z",
};
type Platform = keyof typeof PATHS;
const PLATFORM_BG: Record<Platform, string> = {
  instagram: "linear-gradient(45deg, #FEDA75 0%, #FA7E1E 25%, #D62976 50%, #962FBF 75%, #4F5BD5 100%)",
  tiktok: "#000000",
  whatsapp: "#25D366",
};
function Icon({ name, size = 38 }: { name: Platform; size?: number }) {
  return (
    <span className="sv-icon" style={{ width: size, height: size, borderRadius: size * 0.29, background: PLATFORM_BG[name] }}>
      <svg viewBox="0 0 24 24" width={size * 0.58} height={size * 0.58} fill="#FFFFFF" aria-hidden="true">
        <path d={PATHS[name]} />
      </svg>
    </span>
  );
}
function Bubble({ icon, x, y, at, children }: { icon: Platform; x: number; y: number; at: number; children: ReactNode }) {
  return (
    <At className="sv-bubble" style={{ left: x, top: y, ...floatIn(at) }}>
      <Icon name={icon} />
      {children}
    </At>
  );
}
/** A number that ticks through `steps`, then stays on the last one. */
function Counter({ steps, at, every, style }: { steps: string[]; at: number; every: number; style?: CSSProperties }) {
  return (
    <div style={{ position: "relative", ...style }}>
      <span style={{ visibility: "hidden" }}>{steps[steps.length - 1]}</span>
      {steps.map((s, i) => (
        <At key={i} style={{ position: "absolute", inset: 0, ...(i === steps.length - 1 ? enter("xvIn", at + i * every, 0.01, "linear") : { animation: `xvIn .01s linear ${at + i * every}s both, xvOut .01s linear ${at + (i + 1) * every}s forwards` }) }}>
          {s}
        </At>
      ))}
    </div>
  );
}
/** A divider: which fix, and what it does. */
function Chapter({ start, end, n, title }: { start: number; end: number; n: string; title: string }) {
  return (
    <Scene start={start} end={end} fade={0.2}>
      <div className="sv-night" />
      <At style={{ position: "absolute", left: 0, right: 0, top: 350, display: "grid", justifyItems: "center", textAlign: "center" }}>
        <At className="xv-mono" style={{ fontSize: 22, fontWeight: 700, letterSpacing: "0.2em", color: "var(--gold)", ...enter("xvUp", start + 0.05, 0.35) }}>
          {n}
        </At>
        <At style={{ marginTop: 10, width: 120, height: 3, borderRadius: 3, background: "var(--brand)", ...enter("xvStrike", start + 0.15, 0.4) }} />
        <div className="sv-say sv-say-night" style={{ position: "static", marginTop: 22, maxWidth: 420, fontSize: 50, lineHeight: "56px" }}>
          {title.split(" ").map((w, i) => (
            <span key={i} style={{ display: "inline-block", marginRight: "0.26em", ...enter("xvWord", start + 0.2 + i * 0.08, 0.4) }}>
              {w}
            </span>
          ))}
        </div>
      </At>
    </Scene>
  );
}
/** The phone with real screens: [file, from] slide in from the right; taps at [x, y, at] in screen px (282 wide). */
function RealPhone({ at, top, zoom, screens, taps = [], children }: { at: number; top: number; zoom: number; screens: [string, number][]; taps?: [number, number, number][]; children?: ReactNode }) {
  return (
    <At style={{ position: "absolute", left: "50%", top, translate: "-50% 0", ...enter("xvRise", at, 0.5) }}>
      <div style={{ zoom }}>
        <div className="bv-phone">
          <div className="bv-screen">
            {screens.map(([src, from], i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={`${SCR}/${src}.jpg`} alt="" style={{ zIndex: i + 1, ...(i ? enter("bvSlideIn", from, 0.4) : {}) }} />
            ))}
            {taps.map(([x, y, t]) => (
              <At key={t} className="bv-tap" style={{ left: x, top: y, opacity: 0, animation: `bvTap .6s ease-out ${t - 0.3}s both` }} />
            ))}
            {children}
          </div>
        </div>
      </div>
    </At>
  );
}

const SPARKS = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2 + 0.3;
  const r = i % 2 ? 150 : 210;
  return { dx: Math.round(Math.cos(angle) * r), dy: Math.round(Math.sin(angle) * r), size: i % 3 === 0 ? 30 : 20, delay: (i % 4) * 0.04 };
});
const ORBIT = ["c1.webp", "c2.webp", "c3.webp", "c4.webp", "c5.webp"];
const LEADS: [string, string][] = [
  ["Adaeze O.", "0803 ••• 4417"],
  ["Tunde A.", "0816 ••• 2290"],
  ["Mama Kemi", "0705 ••• 8812"],
];
const BILLS: [string, string][] = [
  ["Shop rent", "₦250,000 · due"],
  ["Fuel for the gen", "₦1,400 a litre"],
  ["Your staff", "payday on Friday"],
];

export default async function BrandVideoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const sp = await searchParams;
  const code = typeof sp.code === "string" ? sp.code.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) : "";
  const qr = await qrSvg("BG-7X4QP");

  return (
    <main style={{ display: "grid", placeItems: "center", minHeight: "100vh", background: "var(--night)" }}>
      <div className="xv" data-theme="light" data-length={LENGTH}>
        {/* 0–6.6 · Rent doesn't care: the empty chair, the bills slam down */}
        <Scene start={0} end={6.6} fade={0.01}>
          <At style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
            <At style={{ position: "absolute", inset: 0, transformOrigin: "50% 60%", animation: `svPush 6.6s linear 0s both` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${IMG}/chair.webp`} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </At>
          </At>
          <div style={{ position: "absolute", inset: 0, background: "color-mix(in srgb, var(--night) 55%, transparent)" }} />
          <div className="sv-scrim" />
          <Say top={130} at={0.2} words="Your rent doesn't care" night size={42} />
          <Say top={178} at={0.8} words="if your chair is empty." night size={42} hot={[4]} />
          <At style={{ position: "absolute", left: 48, right: 48, top: 300, display: "grid", gap: 14 }}>
            {BILLS.map(([what, how], i) => (
              <At key={what} className="bv-bill" style={enter("xvSlam", 1.8 + i * 0.6, 0.4, "ease-out")}>
                <span>
                  {what}
                  <small>{how}</small>
                </span>
                <span className="bv-due">DUE</span>
              </At>
            ))}
          </At>
          <At className="xv-pill" style={{ position: "absolute", left: "50%", top: 590, translate: "-50% 0", fontSize: 28, padding: "10px 24px", ...enter("xvPop", 3.8, 0.3) }}>
            <span>🕑</span>
            <Counter steps={["10:00", "11:00", "12:00", "1:00", "2:00", "3:00"]} at={3.9} every={0.32} style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }} />
          </At>
          <Say top={690} at={4.6} words="Every empty hour costs you money." night size={34} hot={[1, 2]} />
        </Scene>

        {/* 6.6–10.6 · Views, nobody comes in */}
        <Scene start={6.5} end={10.6}>
          <div className="sv-light" />
          <At className="sv-ring" style={{ width: 380, height: 380, left: 80, top: 230, animation: `svPulse 2.4s ease-out 6.7s infinite` }} />
          <At style={enter("xvZoom", 6.55, 0.5)}>
            <Face src="owner-worried.webp" size={270} x={270} y={420} />
          </At>
          <Bubble icon="whatsapp" x={28} y={160} at={6.9}>
            <span>Status · 1.2k viewed</span>
          </Bubble>
          <Bubble icon="tiktok" x={300} y={214} at={7.25}>
            <span>8.4k views</span>
          </Bubble>
          <Bubble icon="instagram" x={28} y={590} at={7.6}>
            <span>♥ 640 likes</span>
          </Bubble>
          <Bubble icon="instagram" x={256} y={640} at={7.95}>
            <span style={{ color: "var(--ink-muted)" }}>0 bookings</span>
          </Bubble>
          <Say top={724} at={8.4} words="You post every day." />
          <Say top={770} at={9.1} words="Nobody comes in." hot={[0]} />
        </Scene>

        {/* 10.6–16.0 · The money that leaks */}
        <Scene start={10.5} end={16.0}>
          <div className="sv-light" />
          <Say top={120} at={10.6} words="And the ones who do…" size={36} />
          <At className="bv-leak" style={{ top: 190, ...enter("xvLeft", 11.0, 0.4) }}>
            <span className="msg">How much for knotless? 😍</span>
            <div style={{ textAlign: "right", marginTop: 6 }}>
              <span className="msg out">₦25,000 dear. When are you free?</span>
            </div>
            <div className="cost">Seen. Never replied.</div>
          </At>
          <At className="bv-leak" style={{ top: 372, ...enter("xvLeft", 12.4, 0.4) }}>
            <span className="msg">See you 2pm! 🙏🏾</span>
            <div className="cost">
              2:45pm. Didn&apos;t come. <span style={{ color: "var(--ink-muted)", fontWeight: 700 }}>₦18,500 gone</span>
            </div>
          </At>
          <At className="bv-leak" style={{ top: 506, ...enter("xvLeft", 13.8, 0.4) }}>
            <span className="msg">I&apos;ve sent it, check 🙏🏾</span>
            <div className="cost">No alert came in. Fake.</div>
          </At>
          <Say top={690} at={14.6} words="Sound familiar?" size={40} />
        </Scene>

        {/* 16.0–18.6 · The turn */}
        <Scene start={15.9} end={18.6}>
          <div className="sv-light" />
          <Face src="owner-smiling.webp" size={230} x={270} y={330} style={enter("xvBurst", 16.0, 0.6)} />
          <At style={{ position: "absolute", left: 0, right: 0, top: 500, display: "grid", justifyItems: "center", ...enter("xvUp", 16.4, 0.45) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/tikka-wordmark.svg" alt="Tikka" width={170} height={54} />
          </At>
          <Say top={600} at={16.7} words="fills your chair" size={42} hot={[1, 2]} hotColor="var(--brand)" />
          <Say top={652} at={17.2} words="and gets you paid first." size={42} />
        </Scene>

        <Chapter start={18.5} end={19.9} n="1 · DROPS" title="Bring new customers in" />

        {/* 19.9–24.2 · Limited rewards, on one link, everywhere */}
        <Scene start={19.8} end={24.2}>
          <div className="sv-light" />
          <At style={{ position: "absolute", left: 0, right: 0, top: 112, display: "flex", justifyContent: "center", ...enter("xvRise", 19.9, 0.6) }}>
            <div className="sv-pack" style={{ zoom: 0.74 }}>
              <TikkaPack as="div" businessName={FACE.name} initials={FACE.initials} brandColor={FACE.brandColor} onBrandColor={FACE.onBrandColor} total={50} contents={{ legendary: 2, rare: 8, thankYou: 40 }} items={ITEMS} meta="Makeup artist · Bodija, Ibadan" verified />
            </div>
          </At>
          <At className="xv-pill" style={{ position: "absolute", left: "50%", top: 450, translate: "-50% 0", background: "var(--surface-raised)", color: "var(--ink)", fontSize: 16, boxShadow: "var(--shadow-raised)", ...enter("xvPop", 20.5, 0.35) }}>
            <span style={{ whiteSpace: "nowrap" }}>🔗 usetikka.com/d/bisiglam</span>
          </At>
          <svg className="sv-line" viewBox="0 0 540 960" width={540} height={960} style={{ position: "absolute", inset: 0 }} aria-hidden="true">
            {["M270 496 C270 545 75 545 75 596", "M270 496 C270 545 205 545 205 596", "M270 496 C270 545 335 545 335 596", "M270 496 C270 545 465 545 465 596"].map((d, i) => (
              <path key={d} d={d} style={{ animation: `svDraw .6s ${EASE} ${20.8 + i * 0.1}s both` }} />
            ))}
          </svg>
          {(["instagram", "tiktok", "whatsapp"] as Platform[]).map((p, i) => (
            <At key={p} style={{ position: "absolute", left: [42, 172, 302][i], top: 600, ...floatIn(21.3 + i * 0.13) }}>
              <Icon name={p} size={66} />
            </At>
          ))}
          <At style={{ position: "absolute", left: 432, top: 600, width: 66, height: 66, borderRadius: 19, background: "var(--surface-raised)", padding: 7, boxShadow: "var(--shadow-raised)", ...floatIn(21.7) }}>
            <div style={{ width: "100%", height: "100%" }} dangerouslySetInnerHTML={{ __html: qr }} />
          </At>
          <Say top={700} at={21.9} words="Put limited rewards on one link." size={34} />
          <Say top={744} at={22.7} words="Your followers claim them free." size={34} />
        </Scene>

        {/* 24.2–29.2 · They claim on WhatsApp */}
        <Scene start={24.1} end={29.2}>
          <div className="sv-light" />
          <At style={{ position: "absolute", left: "50%", top: 110, translate: "-50% 0", ...enter("xvRise", 24.2, 0.5) }}>
            <div style={{ zoom: 0.9 }}>
              <div className="xv-phone">
                <div className="xv-screen" style={{ background: "var(--surface)" }}>
                  <div className="xv-layer" style={{ background: "var(--night)", color: "var(--on-night)", ...during(24.2, 27.4, 0.2) }}>
                    <div style={{ display: "grid", justifyItems: "center", paddingTop: 40 }}>
                      <span className="xv-pill" style={{ fontSize: 13, padding: "6px 12px", ...enter("xvIn", 24.4, 0.3, "linear") }}>
                        <Tick className="size-4" /> Claimed free on WhatsApp
                      </span>
                      <div style={{ position: "relative", width: 230, height: 322, marginTop: 34 }}>
                        <At style={{ position: "absolute", inset: -40, borderRadius: 999, background: "radial-gradient(closest-side, var(--rarity-rare), transparent)", ...enter("xvGlowOn", 25.65, 0.5) }} />
                        <At style={{ position: "absolute", inset: 0, transformOrigin: "50% 90%", ...enter("xvShake", 24.8, 0.45, "ease-in-out") }}>
                          <At style={{ animation: `xvSquashOut .25s ease-in 25.35s forwards` }}>
                            <SoloCard zoom={0.82} label="" face={FACE} total={50} claimedBy="Adaeze" />
                          </At>
                        </At>
                        <At style={{ position: "absolute", inset: 0, ...enter("xvSquashIn", 25.6, 0.3, "ease-out") }}>
                          <SoloCard zoom={0.82} flipped label="" face={FACE} total={50} reveal={RARE} />
                        </At>
                        {SPARKS.map((s, i) => (
                          <At
                            key={i}
                            className="xv-spark"
                            style={{ width: s.size, height: s.size, margin: `${-s.size / 2}px 0 0 ${-s.size / 2}px`, ["--dx" as string]: `${s.dx}px`, ["--dy" as string]: `${s.dy}px`, animation: `xvSparkFly .9s ease-out ${25.65 + s.delay}s both` }}
                          >
                            <Spark className="size-full" />
                          </At>
                        ))}
                      </div>
                      <At style={{ marginTop: 22, fontSize: 24, fontWeight: 800, ...enter("xvWord", 26.0, 0.45) }}>You got a reward!</At>
                    </div>
                  </div>
                  <div className="xv-layer" style={{ background: "var(--surface-sunken)", color: "var(--ink)", ...during(27.4, 29.4, 0.2) }}>
                    <div className="xv-chat-head">
                      <Icon name="whatsapp" size={34} />
                      <span style={{ display: "grid" }}>
                        <b style={{ fontSize: 15 }}>Tikka</b>
                        <span style={{ fontSize: 11, color: "var(--on-night-muted)" }}>Business account</span>
                      </span>
                    </div>
                    <div className="xv-chat-body">
                      <div className="xv-bubble-out">
                        Claim my Tikka from Bisi Glam Studio
                        <span style={{ display: "block", textAlign: "right", fontSize: 10, color: "var(--ink-muted)" }}>9:41 ✓✓</span>
                      </div>
                      <At className="xv-bubble-in" style={enter("xvUp", 27.6, 0.35)}>
                        <div style={{ display: "grid", placeItems: "center", padding: "6px 0 8px", borderRadius: 10, background: "var(--night)" }}>
                          <SoloCard zoom={0.42} flipped label="" face={FACE} total={50} reveal={RARE} />
                        </div>
                        <p style={{ marginTop: 6 }}>
                          🎉 You got a reward from Bisi Glam Studio! 20% off any service · Code <b>BG-7X4QP</b>. Show this at the counter.
                        </p>
                      </At>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </At>
          <Say top={696} at={24.6} words="They claim it on WhatsApp." size={34} />
          <Say top={740} at={26.0} words="Then come in to use it." size={34} />
        </Scene>

        {/* 29.2–33.0 · They walk in; every number is yours */}
        <Scene start={29.1} end={33.0}>
          <At style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
            <At style={{ position: "absolute", inset: 0, transformOrigin: "50% 60%", animation: `svPushSlow 3.9s linear 29.1s both` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${IMG}/chair.webp`} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </At>
          </At>
          <div className="sv-scrim" />
          <At style={{ animation: `xvBurst .55s ${EASE} 29.25s both, svShrinkUp .45s ${EASE} 30.05s forwards` }}>
            <Face src="c1.webp" size={200} x={270} y={440} />
            <At className="xv-pill" style={{ position: "absolute", left: 200, top: 552, background: "var(--success)", color: "var(--on-success)", fontSize: 17, ...enter("xvPop", 29.6, 0.3) }}>
              <Tick className="size-4" /> Came in
            </At>
          </At>
          <At className="sv-card" style={{ position: "absolute", left: 50, right: 50, top: 380, padding: "16px 18px 6px", ...during(30.3, 33.1, 0.2) }}>
            <p style={{ fontSize: 17, fontWeight: 800 }}>Your new customers · 21</p>
            {LEADS.map(([n, p], i) => (
              <At key={n} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderTop: i ? "1px solid var(--line)" : undefined, ...enter("svSlideUp", 30.45 + i * 0.15, 0.3) }}>
                <span style={{ width: 32, height: 32, borderRadius: 999, background: "var(--brand-soft)", color: "var(--brand)", display: "grid", placeItems: "center", fontWeight: 800 }}>{n[0]}</span>
                <span style={{ flex: 1 }}>
                  <b style={{ display: "block", fontSize: 15 }}>{n}</b>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--ink-muted)" }}>{p}</span>
                </span>
              </At>
            ))}
          </At>
          <Say top={696} at={29.4} words="New customers walk in." night size={34} />
          <Say top={740} at={30.6} words="Every name and number is yours." night size={34} />
        </Scene>

        {/* 33.0–36.6 · Proof: one real drop */}
        <Scene start={32.9} end={36.6}>
          <div className="sv-light" />
          <At className="xv-mono" style={{ position: "absolute", left: 0, right: 0, top: 150, textAlign: "center", fontSize: 18, fontWeight: 700, letterSpacing: "0.16em", color: "var(--brand)", ...enter("xvUp", 33.0, 0.35) }}>
            ONE MAKEUP ARTIST&apos;S DROP
          </At>
          <At style={{ position: "absolute", left: 40, right: 40, top: 200, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <At className="bv-stat" style={enter("xvPop", 33.3, 0.35)}>
              <b>21</b>
              <span>people claimed</span>
            </At>
            <At className="bv-stat" style={enter("xvPop", 33.7, 0.35)}>
              <b>10</b>
              <span>new customers came in</span>
            </At>
            <At className="bv-stat" style={{ gridColumn: "1 / -1", ...enter("xvSlam", 34.2, 0.45, "ease-out") }}>
              <b style={{ fontSize: 56, lineHeight: "60px", color: "var(--success)" }}>₦230,000+</b>
              <span>they spent</span>
            </At>
          </At>
          <Say top={560} at={35.0} words="The rewards cost about ₦45,000." size={30} />
        </Scene>

        <Chapter start={36.5} end={37.9} n="2 · BOOKINGS" title="Make them show up and pay" />

        {/* 37.9–44.6 · The real booking: prices, a free time, a deposit */}
        <Scene start={37.8} end={44.6}>
          <div className="sv-light" />
          <RealPhone
            at={37.9}
            top={104}
            zoom={0.9}
            screens={[
              ["page", 37.9],
              ["book-2-time", 39.5],
              ["book-3-pay", 41.0],
              ["pass", 42.8],
            ]}
            taps={[
              [141, 584, 39.2],
              [229, 211, 40.2],
              [223, 581, 40.7],
              [189, 573, 42.5],
            ]}
          />
          <Say top={694} at={38.1} words="Your own page. Your prices." size={32} />
          <Say top={736} at={41.2} words="A deposit holds the time." size={32} hot={[1]} hotColor="var(--brand)" />
        </Scene>

        {/* 44.6–48.2 · The owner's day, and the money is real */}
        <Scene start={44.5} end={48.2}>
          <div className="sv-light" />
          <RealPhone at={44.6} top={104} zoom={0.9} screens={[["today", 44.6]]}>
            <At className="bv-notif" style={{ animation: `bvNotif 2.4s ${EASE} 45.0s both` }}>
              <span style={{ flex: "none", width: 32, height: 32, borderRadius: 9, background: "var(--night)", display: "grid", placeItems: "center" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/tikka-mark-reversed.svg" alt="" width={22} height={22} style={{ position: "static", width: 22, height: 22 }} />
              </span>
              <span>
                <b>₦6,000 deposit paid</b>
                Tolu booked Soft glam, Mon 10:00am.
              </span>
            </At>
          </RealPhone>
          <Say top={694} at={44.9} words="Paid to your bank. No fake alerts." size={28} />
          <Say top={736} at={46.2} words="Who's coming. Who owes you." size={28} />
        </Scene>

        <Chapter start={48.1} end={49.4} n="3 · LOYALTY CARD" title="Bring them back again" />

        {/* 49.4–52.8 · The loyalty card */}
        <Scene start={49.3} end={52.8}>
          <div className="sv-light" />
          <RealPhone at={49.4} top={104} zoom={0.9} screens={[["loyalty", 49.4]]} />
          <Say top={696} at={49.7} words="Every visit, a stamp." size={32} />
          <Say top={736} at={50.6} words="Rewards bring them back." size={32} />
        </Scene>

        {/* 52.8–55.4 · More people in */}
        <Scene start={52.7} end={55.4}>
          <div className="sv-light" />
          <At className="sv-ring" style={{ width: 400, height: 400, left: 70, top: 150 }} />
          <Face src="owner-smiling.webp" size={220} x={270} y={350} style={enter("xvZoom", 52.8, 0.5)} />
          <At style={{ position: "absolute", left: 70, top: 150, width: 400, height: 400, animation: `svSpin 24s linear 52.8s both` }}>
            {ORBIT.map((src, i) => {
              const a = (i / ORBIT.length) * Math.PI * 2 - Math.PI / 2;
              return (
                <At key={src} style={{ position: "absolute", left: 200 + Math.cos(a) * 200 - 42, top: 200 + Math.sin(a) * 200 - 42, width: 84, height: 84, animation: `svUnspin 24s linear 52.8s both` }}>
                  <At style={{ position: "absolute", inset: 0, ...enter("xvPop", 53.0 + i * 0.12, 0.35) }}>
                    <Face src={src} size={84} x={42} y={42} />
                  </At>
                </At>
              );
            })}
          </At>
          <Say top={640} at={53.4} words="More people in." size={40} />
          <Say top={690} at={54.0} words="No empty chairs." size={40} hot={[0, 1, 2]} hotColor="var(--brand)" />
        </Scene>

        {/* 55.4–59 · The end card */}
        <Scene start={55.3} end={LENGTH + 1}>
          <div className="sv-light" />
          <At style={{ position: "absolute", left: 40, right: 40, top: 120, display: "grid", justifyItems: "center", gap: 14 }}>
            <At style={enter("xvBurst", 55.4, 0.5)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/tikka-lockup.svg" alt="Tikka" width={200} height={58} />
            </At>
            <At className="sv-card" style={{ width: "100%", padding: "16px 18px", display: "grid", gap: 10, ...enter("svSlideUp", 55.7, 0.45) }}>
              <p className="xv-mono" style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.12em", color: "var(--success)" }}>FREE</p>
              <div className="bv-tick">
                <i>✓</i>
                <span>
                  Your booking page, and <b>deposits to your bank</b>
                </span>
              </div>
              <p className="xv-mono" style={{ marginTop: 4, fontSize: 13, fontWeight: 700, letterSpacing: "0.12em", color: "var(--brand)" }}>TIKKA PLUS · ₦10,000 A MONTH</p>
              <div className="bv-tick">
                <i>✓</i>
                <span>
                  <b>A drop every month</b> for new customers
                </span>
              </div>
              <div className="bv-tick">
                <i>✓</i>
                <span>
                  <b>A loyalty card</b> that brings them back
                </span>
              </div>
              <div className="bv-tick">
                <i>✓</i>
                <span>Your business <b>first in search</b></span>
              </div>
            </At>
            <At style={{ width: 360, ...enter("xvUp", 56.4, 0.4) }}>
              <div className="xv-btn" style={{ height: 60, fontSize: 22 }}>{code ? `usetikka.com/join/${code}` : "Start free · usetikka.com"}</div>
            </At>
            {code && (
              <At className="bv-code" style={enter("xvPop", 56.9, 0.35)}>
                <p className="xv-mono" style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.14em", color: "var(--ink-muted)" }}>REFERRAL CODE</p>
                <p className="xv-mono" style={{ fontSize: 34, fontWeight: 700, color: "var(--brand)" }}>{code}</p>
              </At>
            )}
          </At>
        </Scene>
      </div>
    </main>
  );
}
