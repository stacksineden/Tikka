import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import { alpha, loadFonts, loadSerif, mix } from "./og-art";
import type { PageStyle } from "./types";

// Ready posts (Tikka Plus phase 2 step 3, docs/PLUS_PHASES.md): pictures for WhatsApp status
// (1080×1920) and Instagram (1080×1080) in the business's own brand, drawn in the look of its page
// style. Customer-facing: no Tikka explanation, one reason to book, the link last. The business page
// is the business's own website (design/BRAND.md), so each style's own palette is used here.

export type PostLayout = "status" | "square";

export interface PostBusiness {
  name: string;
  slug: string;
  brandColor: string;
  onBrandColor: string;
  where: string;
  style: PageStyle;
}

export type ReadyPost =
  | { kind: "service"; service: string; price: string; detail: string; photo: string }
  | { kind: "free"; days: { day: string; times: string[] }[]; photo?: string }
  | { kind: "review"; text: string; who: string; service: string; photo?: string }
  | { kind: "before_after"; service: string; price: string; before: string | Buffer; after: string | Buffer };

let monoFont: Promise<{ name: string; data: ArrayBuffer; weight: 400; style: "normal" }[]> | undefined;

/** Space Mono for labels and timecodes (never amounts: its ₦ reads like "#"). */
function loadMono() {
  monoFont ??= (async () => {
    const css = await fetch("https://fonts.googleapis.com/css2?family=Space+Mono").then((r) => r.text());
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!url) throw new Error("no ttf");
    return [{ name: "Mono", data: await fetch(url).then((r) => r.arrayBuffer()), weight: 400 as const, style: "normal" as const }];
  })().catch(() => []);
  return monoFont;
}

interface Photo {
  src: string;
  /** Its main colour, for the Gallery room. */
  tone: string;
}

/**
 * A photo (a public path, a URL, or a photo sent from the owner's phone for this picture only) as
 * JPEG data the renderer can draw, with its main colour. Phone photos are turned the right way up.
 */
async function photoData(src: string | Buffer, width: number, grey = false): Promise<Photo | null> {
  try {
    const buf = Buffer.isBuffer(src)
      ? src
      : src.startsWith("/")
      ? await readFile(join(process.cwd(), "public", src))
      : await fetch(src).then(async (r): Promise<Buffer> => {
          if (!r.ok) throw new Error(String(r.status));
          return Buffer.from(await r.arrayBuffer());
        });
    const sharp = (await import("sharp")).default;
    let img = sharp(buf).rotate().resize({ width, withoutEnlargement: true });
    if (grey) img = img.modulate({ saturation: 0.35, brightness: 0.94 }).blur(1.2);
    const jpg = await img.jpeg({ quality: 84 }).toBuffer();
    const { dominant } = await sharp(buf).stats();
    const tone = `#${[dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    return { src: `data:image/jpeg;base64,${jpg.toString("base64")}`, tone };
  } catch {
    return null;
  }
}

/** What every style draws, worked out once from the post. */
interface Slots {
  eyebrow: string;
  title: string;
  quote: boolean;
  detail: string;
  price?: string;
  lines?: { day: string; times: string[] }[];
  photos: { photo: Photo; label?: string }[];
  cta: string;
  link: string;
}

const STARS = "stars";
const STAR = "M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6z";

/** Five stars (the fonts have no ★). */
function Stars({ size, color }: { size: number; color: string }) {
  return (
    <div style={{ display: "flex", gap: size * 0.2 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24">
          <path d={STAR} fill={color} />
        </svg>
      ))}
    </div>
  );
}

/** The small line above the headline: the stars for a review, else the words. */
function eyebrow(s: Slots, b: PostBusiness, booking: string, size: number, color: string): ReactNode {
  if (s.eyebrow === STARS) return <Stars size={size * 1.5} color={color} />;
  return s.eyebrow === b.name ? booking : s.eyebrow;
}

function slotsFor(p: ReadyPost, b: PostBusiness, photos: (Photo | null)[]): Slots {
  const link = `usetikka.com/${b.slug}`;
  const ok = (x: Photo | null, label?: string) => (x ? [{ photo: x, label }] : []);
  switch (p.kind) {
    case "service":
      return { eyebrow: b.name, title: p.service, quote: false, detail: p.detail, price: p.price, photos: ok(photos[0]), cta: "Book your time", link };
    case "free":
      // A full week: still worth posting, for next week.
      if (!p.days.length) return { eyebrow: "Booking next week", title: "This week is fully booked", quote: false, detail: "Next week is open. Pick your time before it fills up too.", photos: ok(photos[0] ?? null), cta: "Book next week", link };
      return { eyebrow: "Free this week", title: "A few times left this week", quote: false, detail: "Tap the link to pick one before they go.", lines: p.days, photos: ok(photos[0] ?? null), cta: "Pick a time", link };
    case "review":
      return { eyebrow: STARS, title: p.text, quote: true, detail: `${p.who} · ${p.service}`, photos: ok(photos[0] ?? null), cta: "Book yours", link };
    case "before_after":
      return { eyebrow: "Before and after", title: p.service, quote: false, detail: b.where, price: p.price, photos: [...ok(photos[0], "Before"), ...ok(photos[1], "After")], cta: "Book your time", link };
  }
}

type Draw = (s: Slots, b: PostBusiness, tall: boolean) => ReactNode;

const SERIF = "Fraunces";
const SANS = "Bricolage";
const MONO = "Mono";

/** Photos side by side (before and after) or one, filling the box. */
function Photos({ s, radius, gap, labelStyle }: { s: Slots; radius: number | string; gap: number; labelStyle: Record<string, string | number> }) {
  return (
    <div style={{ display: "flex", flex: 1, gap, minHeight: 0 }}>
      {s.photos.map((x, i) => (
        <div key={i} style={{ position: "relative", display: "flex", flex: 1, overflow: "hidden", borderRadius: radius }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the image renderer draws plain <img> */}
          <img src={x.photo.src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 22%" }} />
          {x.label && <div style={{ position: "absolute", left: 24, ...("top" in labelStyle ? {} : { bottom: 24 }), display: "flex", ...labelStyle }}>{x.label}</div>}
        </div>
      ))}
    </div>
  );
}

/** Free times as rows: the day, then its times. */
function Times({ s, tall, dayStyle, chip }: { s: Slots; tall: boolean; dayStyle: Record<string, string | number>; chip: Record<string, string | number> }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: tall ? 26 : 16 }}>
      {(s.lines ?? []).map((d) => (
        <div key={d.day} style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ display: "flex", width: tall ? 230 : 170, flexShrink: 0, ...dayStyle }}>{d.day}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            {d.times.map((t) => (
              <div key={t} style={{ display: "flex", ...chip }}>
                {t}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const titleSize = (s: Slots, tall: boolean, big: number) => {
  const n = s.title.length;
  const k = s.quote ? (n > 110 ? 0.5 : n > 70 ? 0.6 : 0.72) : n > 28 ? 0.72 : n > 18 ? 0.86 : 1;
  return Math.round(big * k * (tall ? 1 : 0.72));
};

// EDITORIAL: light paper, a big photo, the headline in large Fraunces, the business's colour on the button.
const editorial: Draw = (s, b, tall) => {
  const paper = "#FAF7F2";
  const ink = "#1C1715";
  const deep = mix(b.brandColor, ink, 0.25);
  const hasPhoto = s.photos.length > 0;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: paper, color: ink, fontFamily: SANS }}>
      {hasPhoto && (
        <div style={{ display: "flex", position: "relative", height: tall ? (s.lines ? 640 : 1060) : s.lines ? 300 : 560 }}>
          <Photos s={s} radius={0} gap={6} labelStyle={{ background: paper, color: ink, padding: "10px 22px", borderRadius: 99, fontSize: tall ? 28 : 22, fontWeight: 800 }} />
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: tall ? 360 : 180, display: "flex", backgroundImage: "linear-gradient(180deg, rgba(0,0,0,.45), rgba(0,0,0,0))" }} />
          <div style={{ position: "absolute", left: tall ? 72 : 56, top: tall ? 210 : 44, display: "flex", color: "#FFFFFF", fontFamily: SERIF, fontSize: tall ? 40 : 30 }}>{b.name}</div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: tall ? `${hasPhoto ? 64 : 230}px 72px 240px` : "40px 56px 48px" }}>
        {!hasPhoto && <div style={{ display: "flex", fontFamily: SERIF, fontSize: tall ? 40 : 30, marginBottom: 40 }}>{b.name}</div>}
        <div style={{ display: "flex", fontSize: tall ? 26 : 20, fontWeight: 800, letterSpacing: 5, textTransform: "uppercase", color: deep }}>{eyebrow(s, b, "Book now", tall ? 26 : 20, deep)}</div>
        <div style={{ display: "flex", marginTop: tall ? 18 : 10, fontFamily: SERIF, fontStyle: s.quote ? "italic" : "normal", fontSize: titleSize(s, tall, 112), lineHeight: 1.04, letterSpacing: -2 }}>
          {s.quote ? `“${s.title}”` : s.title}
        </div>
        <div style={{ display: "flex", marginTop: tall ? 18 : 10, fontSize: tall ? 32 : 24, color: mix(ink, paper, 0.4) }}>{s.detail}</div>
        {s.lines && (
          <div style={{ display: "flex", marginTop: tall ? 48 : 24 }}>
            <Times s={s} tall={tall} dayStyle={{ fontSize: tall ? 34 : 26, fontWeight: 800 }} chip={{ border: `2px solid ${alpha(ink, 0.2)}`, borderRadius: 99, padding: tall ? "12px 26px" : "8px 18px", fontSize: tall ? 30 : 22 }} />
          </div>
        )}
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24 }}>
          {s.price ? <div style={{ display: "flex", fontFamily: SERIF, fontSize: tall ? 72 : 52, color: deep }}>{s.price}</div> : <div style={{ display: "flex" }} />}
        </div>
        <div style={{ display: "flex", marginTop: tall ? 26 : 16, alignItems: "center", justifyContent: "space-between", background: b.brandColor, color: b.onBrandColor, borderRadius: 99, padding: tall ? "30px 44px" : "20px 32px" }}>
          <div style={{ display: "flex", fontSize: tall ? 38 : 28, fontWeight: 800 }}>{s.cta}</div>
          <div style={{ display: "flex", fontSize: tall ? 30 : 22, fontWeight: 500 }}>{s.link}</div>
        </div>
      </div>
    </div>
  );
};

// LUXE: espresso black, warm paper, a champagne accent from their colour, the photo in an arch,
// wide-spaced small capitals and hairlines.
const luxe: Draw = (s, b, tall) => {
  const bg = "#0D0B0A";
  const paper = "#F5EDE3";
  const acc = mix(b.brandColor, "#E6CFAF", 0.58);
  const caps = { fontSize: tall ? 24 : 18, letterSpacing: 9, textTransform: "uppercase" as const, color: alpha(paper, 0.66) };
  const hasPhoto = s.photos.length > 0;
  const arch = tall ? 420 : 240;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: bg, backgroundImage: `radial-gradient(60% 40% at 50% 30%, ${alpha(b.brandColor, 0.22)}, rgba(0,0,0,0))`, color: paper, fontFamily: SANS, padding: tall ? "200px 80px 230px" : "56px 64px 52px" }}>
      <div style={{ display: "flex", ...caps }}>{b.name}</div>
      <div style={{ display: "flex", width: 120, height: 1, background: alpha(acc, 0.7), marginTop: tall ? 30 : 18 }} />
      {hasPhoto && (
        <div style={{ display: "flex", width: s.photos.length > 1 ? "100%" : tall ? 760 : 420, height: tall ? (s.lines ? 520 : 820) : s.lines ? 220 : 400, marginTop: tall ? 52 : 26, padding: 10, border: `2px solid ${alpha(acc, 0.55)}`, borderRadius: `${arch}px ${arch}px 8px 8px` }}>
          <Photos s={s} radius={`${arch - 10}px ${arch - 10}px 4px 4px`} gap={10} labelStyle={{ ...caps, color: paper, fontSize: tall ? 22 : 16, background: alpha(bg, 0.6), padding: "8px 18px" }} />
        </div>
      )}
      <div style={{ display: "flex", marginTop: tall ? 56 : 26, ...caps, color: acc }}>{eyebrow(s, b, "Now booking", tall ? 24 : 18, acc)}</div>
      <div style={{ display: "flex", textAlign: "center", justifyContent: "center", marginTop: tall ? 20 : 10, fontFamily: SERIF, fontStyle: s.quote ? "italic" : "normal", fontSize: titleSize(s, tall, 96), lineHeight: 1.08, letterSpacing: -1 }}>
        {s.quote ? `“${s.title}”` : s.title}
      </div>
      <div style={{ display: "flex", marginTop: tall ? 18 : 10, fontSize: tall ? 30 : 22, color: alpha(paper, 0.66) }}>{s.detail}</div>
      {s.lines && (
        <div style={{ display: "flex", marginTop: tall ? 44 : 22 }}>
          <Times s={s} tall={tall} dayStyle={{ ...caps, color: acc, fontSize: tall ? 26 : 18 }} chip={{ border: `1px solid ${alpha(acc, 0.6)}`, padding: tall ? "12px 26px" : "8px 18px", fontSize: tall ? 30 : 22, fontFamily: SERIF }} />
        </div>
      )}
      {s.price && <div style={{ display: "flex", marginTop: tall ? 30 : 14, fontFamily: SERIF, fontSize: tall ? 60 : 42, color: acc }}>{s.price}</div>}
      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, border: `2px solid ${acc}`, padding: tall ? "28px 70px" : "18px 48px", color: paper }}>
        <div style={{ display: "flex", ...caps, color: paper, fontSize: tall ? 28 : 20 }}>{s.cta}</div>
        <div style={{ display: "flex", fontFamily: SERIF, fontSize: tall ? 34 : 24, color: acc }}>{s.link}</div>
      </div>
    </div>
  );
};

// SOFT STUDIO: warm white tinted with their colour, a floating white card with round corners and a
// soft shadow, friendly Fraunces, a pill button in their colour.
const soft: Draw = (s, b, tall) => {
  const bg = mix(b.brandColor, "#FBF8F4", 0.9);
  const ink = "#221E1C";
  const acc = mix(b.brandColor, ink, 0.18);
  const hasPhoto = s.photos.length > 0;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: bg, backgroundImage: `radial-gradient(50% 35% at 85% 10%, ${alpha(b.brandColor, 0.22)}, rgba(0,0,0,0)), radial-gradient(45% 30% at 5% 85%, ${alpha(b.brandColor, 0.16)}, rgba(0,0,0,0))`, color: ink, fontFamily: SANS, padding: tall ? "190px 64px 220px" : "48px 52px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div style={{ display: "flex", width: tall ? 64 : 48, height: tall ? 64 : 48, borderRadius: 99, background: b.brandColor, color: b.onBrandColor, alignItems: "center", justifyContent: "center", fontSize: tall ? 26 : 20, fontWeight: 800 }}>
          {b.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}
        </div>
        <div style={{ display: "flex", fontFamily: SERIF, fontSize: tall ? 38 : 28 }}>{b.name}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, marginTop: tall ? 40 : 24, background: "#FFFFFF", borderRadius: tall ? 56 : 40, padding: tall ? 28 : 20, boxShadow: `0 30px 60px -24px ${alpha(ink, 0.28)}` }}>
        {hasPhoto && (
          <div style={{ display: "flex", height: tall ? (s.lines ? 420 : 760) : s.lines ? 0 : 380 }}>
            <Photos s={s} radius={tall ? 40 : 28} gap={14} labelStyle={{ background: "#FFFFFF", color: ink, padding: "10px 22px", borderRadius: 99, fontSize: tall ? 26 : 20, fontWeight: 800 }} />
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: tall ? "36px 28px 20px" : "22px 18px 10px" }}>
          <div style={{ display: "flex", alignSelf: "flex-start", background: mix(b.brandColor, "#FFFFFF", 0.86), color: acc, borderRadius: 99, padding: tall ? "10px 24px" : "6px 18px", fontSize: tall ? 26 : 20, fontWeight: 800 }}>
            {eyebrow(s, b, "Booking now", tall ? 24 : 18, acc)}
          </div>
          <div style={{ display: "flex", marginTop: tall ? 22 : 12, fontFamily: SERIF, fontStyle: s.quote ? "italic" : "normal", fontSize: titleSize(s, tall, 92), lineHeight: 1.08, letterSpacing: -1 }}>
            {s.quote ? `“${s.title}”` : s.title}
          </div>
          <div style={{ display: "flex", marginTop: 12, fontSize: tall ? 30 : 22, color: "#6E6662" }}>{s.detail}</div>
          {s.lines && (
            <div style={{ display: "flex", marginTop: tall ? 40 : 20 }}>
              <Times s={s} tall={tall} dayStyle={{ fontSize: tall ? 32 : 24, fontWeight: 800 }} chip={{ background: mix(b.brandColor, "#FFFFFF", 0.86), color: acc, borderRadius: 99, padding: tall ? "12px 26px" : "8px 18px", fontSize: tall ? 30 : 22, fontWeight: 800 }} />
            </div>
          )}
          <div style={{ display: "flex", flex: 1 }} />
          {s.price && <div style={{ display: "flex", fontFamily: SERIF, fontSize: tall ? 64 : 46, color: acc }}>{s.price}</div>}
        </div>
      </div>
      <div style={{ display: "flex", marginTop: tall ? 32 : 20, alignItems: "center", justifyContent: "space-between", background: b.brandColor, color: b.onBrandColor, borderRadius: 99, padding: tall ? "28px 44px" : "18px 32px" }}>
        <div style={{ display: "flex", fontSize: tall ? 36 : 26, fontWeight: 800 }}>{s.cta}</div>
        <div style={{ display: "flex", fontSize: tall ? 28 : 21, fontWeight: 500 }}>{s.link}</div>
      </div>
    </div>
  );
};

// GALLERY: the photo leads, full bleed; the room around it takes the photo's own colour; the words
// sit on a soft scrim in Fraunces italics.
const gallery: Draw = (s, b, tall) => {
  const black = "#0C0C0C";
  const white = "#F5F4F1";
  const room = mix(black, s.photos[0]?.photo.tone ?? b.brandColor, 0.16);
  const acc = mix(b.brandColor, white, 0.3);
  const hasPhoto = s.photos.length > 0;
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", background: room, color: white, fontFamily: SANS }}>
      {hasPhoto && (
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, display: "flex", padding: s.lines ? (tall ? "0 0 900px" : "0 0 560px") : 0 }}>
          <Photos s={s} radius={0} gap={4} labelStyle={{ fontFamily: SERIF, fontStyle: "italic", fontSize: tall ? 44 : 32, color: white, top: tall ? 290 : 96 }} />
        </div>
      )}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, display: "flex", backgroundImage: `linear-gradient(180deg, rgba(0,0,0,.35) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) ${s.lines ? 18 : 42}%, ${room.replace("rgb(", "rgba(").replace(")", ",0.94)")} ${s.lines ? 46 : 78}%)` }} />
      <div style={{ position: "relative", display: "flex", flexDirection: "column", flex: 1, padding: tall ? "200px 72px 230px" : "44px 56px 48px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: tall ? 24 : 18, letterSpacing: 6, textTransform: "uppercase", color: alpha(white, 0.85) }}>
          <div style={{ display: "flex" }}>{b.name}</div>
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", fontSize: tall ? 26 : 20, letterSpacing: 6, textTransform: "uppercase", color: acc }}>{eyebrow(s, b, "Now booking", tall ? 26 : 20, acc)}</div>
        <div style={{ display: "flex", marginTop: tall ? 18 : 10, fontFamily: SERIF, fontStyle: "italic", fontSize: titleSize(s, tall, 110), lineHeight: 1.04, letterSpacing: -2 }}>
          {s.quote ? `“${s.title}”` : s.title}
        </div>
        <div style={{ display: "flex", marginTop: 14, fontSize: tall ? 30 : 22, color: alpha(white, 0.72) }}>
          {s.detail}
          {s.price ? `  ·  ${s.price}` : ""}
        </div>
        {s.lines && (
          <div style={{ display: "flex", marginTop: tall ? 44 : 22 }}>
            <Times s={s} tall={tall} dayStyle={{ fontFamily: SERIF, fontStyle: "italic", fontSize: tall ? 40 : 30 }} chip={{ border: `1px solid ${alpha(white, 0.45)}`, borderRadius: 99, padding: tall ? "12px 26px" : "8px 18px", fontSize: tall ? 30 : 22 }} />
          </div>
        )}
        <div style={{ display: "flex", marginTop: tall ? 44 : 24, alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${alpha(white, 0.3)}`, paddingTop: tall ? 30 : 18 }}>
          <div style={{ display: "flex", fontSize: tall ? 36 : 26, fontWeight: 800 }}>{s.cta} →</div>
          <div style={{ display: "flex", fontSize: tall ? 30 : 22, color: alpha(white, 0.8) }}>{s.link}</div>
        </div>
      </div>
    </div>
  );
};

// MINIMAL PORTFOLIO: a white gallery wall, near-black type, hairlines, numbers in mono marked with
// their colour, the name across the top in heavy capitals.
const portfolio: Draw = (s, b, tall) => {
  const bg = "#F6F5F2";
  const ink = "#111111";
  const num = mix(b.brandColor, ink, 0.22);
  const rule = alpha(ink, 0.16);
  const mono = { fontFamily: MONO, fontSize: tall ? 22 : 17, letterSpacing: 2, textTransform: "uppercase" as const };
  const hasPhoto = s.photos.length > 0;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: bg, color: ink, fontFamily: SANS, padding: tall ? "190px 64px 220px" : "48px 52px" }}>
      <div style={{ display: "flex", fontSize: tall ? 64 : 44, fontWeight: 800, letterSpacing: -2, textTransform: "uppercase", lineHeight: 0.95 }}>{b.name}</div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: tall ? 22 : 12, paddingTop: 14, borderTop: `2px solid ${ink}`, ...mono }}>
        <div style={{ display: "flex", color: num }}>{s.eyebrow === STARS ? eyebrow(s, b, "", tall ? 20 : 15, num) : s.eyebrow === b.name ? "01 — Booking" : `01 — ${s.eyebrow}`}</div>
        <div style={{ display: "flex", color: "#6B6A66" }}>{b.where}</div>
      </div>
      {hasPhoto && (
        <div style={{ display: "flex", height: tall ? (s.lines ? 520 : 900) : s.lines ? 0 : 440, marginTop: tall ? 36 : 20 }}>
          <Photos s={s} radius={0} gap={12} labelStyle={{ ...mono, background: bg, color: ink, padding: "6px 12px" }} />
        </div>
      )}
      <div style={{ display: "flex", marginTop: tall ? 40 : 20, fontFamily: s.quote ? SERIF : SANS, fontStyle: s.quote ? "italic" : "normal", fontWeight: s.quote ? 400 : 800, fontSize: titleSize(s, tall, s.quote ? 92 : 100), lineHeight: 1.02, letterSpacing: s.quote ? -1 : -3 }}>
        {s.quote ? `“${s.title}”` : s.title}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: tall ? 20 : 12 }}>
        <div style={{ display: "flex", fontFamily: SERIF, fontStyle: "italic", fontSize: tall ? 36 : 26, color: "#6B6A66" }}>{s.detail}</div>
        {s.price && <div style={{ display: "flex", fontSize: tall ? 44 : 32, fontWeight: 800 }}>{s.price}</div>}
      </div>
      {s.lines && (
        <div style={{ display: "flex", flexDirection: "column", marginTop: tall ? 36 : 18 }}>
          {s.lines.map((d, i) => (
            <div key={d.day} style={{ display: "flex", alignItems: "center", gap: 20, padding: tall ? "18px 0" : "10px 0", borderTop: `1px solid ${rule}` }}>
              <div style={{ display: "flex", ...mono, color: num, width: tall ? 60 : 44 }}>{String(i + 1).padStart(2, "0")}</div>
              <div style={{ display: "flex", fontSize: tall ? 34 : 26, fontWeight: 800, width: tall ? 180 : 140 }}>{d.day}</div>
              <div style={{ display: "flex", fontSize: tall ? 32 : 24 }}>{d.times.join("  ·  ")}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: ink, color: bg, borderRadius: 99, padding: tall ? "28px 44px" : "18px 32px" }}>
        <div style={{ display: "flex", fontSize: tall ? 34 : 26, fontWeight: 800 }}>{s.cta} ↗</div>
        <div style={{ display: "flex", ...mono, fontSize: tall ? 24 : 18, letterSpacing: 1, textTransform: "none" }}>{s.link}</div>
      </div>
    </div>
  );
};

// FILM: black, letterbox bars, timecodes in mono, the photo as a wide frame, their colour on the slate.
const film: Draw = (s, b, tall) => {
  const bg = "#0A0A0A";
  const paper = "#EEEAE3";
  const acc = mix(b.brandColor, "#F1E3C8", 0.4);
  const mono = { fontFamily: MONO, fontSize: tall ? 22 : 17, letterSpacing: 3, textTransform: "uppercase" as const };
  const hasPhoto = s.photos.length > 0;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: bg, color: paper, fontFamily: SANS, padding: tall ? "190px 0 220px" : "44px 0 44px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", padding: tall ? "0 64px" : "0 52px", ...mono, color: alpha(paper, 0.64) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, color: acc }}>
          <div style={{ display: "flex", width: 14, height: 14, borderRadius: 99, background: acc }} />
          {eyebrow(s, b, "Now booking", tall ? 20 : 15, acc)}
        </div>
        <div style={{ display: "flex" }}>{b.name}</div>
      </div>
      {hasPhoto && (
        <div style={{ display: "flex", flexDirection: "column", marginTop: tall ? 40 : 22 }}>
          <div style={{ display: "flex", height: tall ? 18 : 10, background: "#000000" }} />
          <div style={{ display: "flex", height: tall ? (s.lines ? 460 : 900) : s.lines ? 0 : 420 }}>
            <Photos s={s} radius={0} gap={4} labelStyle={{ ...mono, color: paper, background: alpha("#000000", 0.55), padding: "6px 12px" }} />
          </div>
          <div style={{ display: "flex", height: tall ? 18 : 10, background: "#000000" }} />
          <div style={{ display: "flex", justifyContent: "space-between", padding: tall ? "14px 64px 0" : "8px 52px 0", ...mono, fontSize: tall ? 18 : 14, color: alpha(paper, 0.4) }}>
            <div style={{ display: "flex" }}>Scene 01</div>
            <div style={{ display: "flex" }}>{b.where}</div>
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: tall ? "44px 64px 0" : "20px 52px 0" }}>
        <div style={{ display: "flex", fontFamily: SERIF, fontStyle: s.quote ? "italic" : "normal", fontSize: titleSize(s, tall, 100), lineHeight: 1.05, letterSpacing: -1.5 }}>
          {s.quote ? `“${s.title}”` : s.title}
        </div>
        <div style={{ display: "flex", marginTop: 14, fontSize: tall ? 30 : 22, color: alpha(paper, 0.64) }}>
          {s.detail}
          {s.price ? `  ·  ${s.price}` : ""}
        </div>
        {s.lines && (
          <div style={{ display: "flex", marginTop: tall ? 40 : 20 }}>
            <Times s={s} tall={tall} dayStyle={{ ...mono, color: acc, fontSize: tall ? 24 : 18 }} chip={{ border: `1px solid ${alpha(paper, 0.4)}`, padding: tall ? "12px 24px" : "8px 16px", fontSize: tall ? 30 : 22 }} />
          </div>
        )}
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: paper, color: bg, padding: tall ? "26px 40px" : "16px 28px" }}>
          <div style={{ display: "flex", fontSize: tall ? 34 : 26, fontWeight: 800 }}>{s.cta}</div>
          <div style={{ display: "flex", ...mono, fontSize: tall ? 22 : 17, letterSpacing: 1, textTransform: "none" }}>{s.link}</div>
        </div>
      </div>
    </div>
  );
};

const DRAW: Record<PageStyle, Draw> = { beauty: editorial, luxe, soft, photography: gallery, portfolio, film };

/** The picture, as JPEG (a PNG status picture is about 2 MB). `preview`: about 360px wide. */
export async function readyPostImage(p: ReadyPost, b: PostBusiness, layout: PostLayout, opts: { preview?: boolean; download?: string } = {}): Promise<Response> {
  const tall = layout === "status";
  const srcs: (string | Buffer)[] = p.kind === "before_after" ? [p.before, p.after] : p.photo ? [p.photo] : [];
  const [fonts, serif, mono, ...photos] = await Promise.all([
    loadFonts(),
    loadSerif(),
    loadMono(),
    ...srcs.map((src, i) => photoData(src, p.kind === "before_after" ? 720 : 1080, p.kind === "before_after" && i === 0 && src === (p as { after: string }).after)),
  ]);
  const art = DRAW[b.style](slotsFor(p, b, photos), b, tall);
  const size = tall ? { width: 1080, height: 1920 } : { width: 1080, height: 1080 };
  const png = Buffer.from(await new ImageResponse(<div style={{ display: "flex", width: size.width, height: size.height }}>{art}</div>, { ...size, fonts: [...fonts, ...serif, ...mono] }).arrayBuffer());
  const sharp = (await import("sharp")).default;
  const jpeg = opts.preview
    ? await sharp(png).resize({ width: 360 }).jpeg({ quality: 78, mozjpeg: true }).toBuffer()
    : await sharp(png).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=300",
      ...(opts.download ? { "Content-Disposition": `attachment; filename="${opts.download}"` } : {}),
    },
  });
}
