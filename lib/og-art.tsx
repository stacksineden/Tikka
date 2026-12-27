import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { deepen } from "./color";
import { count, place, shortDate } from "./format";
import { packCountLabel, packLines } from "./pack";
import { rosette, waveRings } from "./guilloche";
import { printWave } from "./print-wave";
import { initialsFrom } from "./setup";
import { TOKENS } from "./tokens";
import type { Business, PublicDrop } from "./types";

// Drop artwork for @vercel/og (TECH_PLAN §15): the link preview (1200×630), the WhatsApp
// status image (1080×1920) and the square post (1080×1080). One design, three layouts.

const SPARK = "M12 2c.6 4.6 2.4 7.6 10 10-7.6 2.4-9.4 5.4-10 10-.6-4.6-2.4-7.6-10-10 7.6-2.4 9.4-5.4 10-10z";

let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 500 | 800; style: "normal" }[]> | undefined;

/** Bricolage Grotesque from Google Fonts as TTF; falls back to the built-in font if offline. */
export function loadFonts() {
  fonts ??= Promise.all(
    ([500, 800] as const).map(async (weight) => {
      const css = await fetch(`https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@${weight}`).then((r) => r.text());
      const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
      if (!url) throw new Error("no ttf");
      return { name: "Bricolage", data: await fetch(url).then((r) => r.arrayBuffer()), weight, style: "normal" as const };
    }),
  ).catch(() => {
    fonts = undefined; // try again next time
    return [];
  });
  return fonts;
}

let serifFonts: Promise<{ name: string; data: ArrayBuffer; weight: 400; style: "normal" | "italic" }[]> | undefined;

/** Fraunces (The Print's serif) as TTF, upright and italic; the built-in font if offline. */
export function loadSerif() {
  serifFonts ??= Promise.all(
    (["normal", "italic"] as const).map(async (style) => {
      const axis = style === "italic" ? "ital,wght@1,400" : "wght@400";
      const css = await fetch(`https://fonts.googleapis.com/css2?family=Fraunces:${axis}`).then((r) => r.text());
      const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
      if (!url) throw new Error("no ttf");
      return { name: "Fraunces", data: await fetch(url).then((r) => r.arrayBuffer()), weight: 400 as const, style };
    }),
  ).catch(() => []);
  return serifFonts;
}

let inkLockup: Promise<string> | undefined;

/** "Made with Tikka"'s one-colour lockup, in ink, as a data URI. */
function loadInkLockup() {
  inkLockup ??= readFile(join(process.cwd(), "public/brand/tikka-lockup-mono-ink.svg")).then(
    (svg) => `data:image/svg+xml;base64,${svg.toString("base64")}`,
  );
  return inkLockup;
}

let wordmarkUri: Promise<string> | undefined;

/** The wordmark as a data URI: the image renderer won't fetch from our own host. */
function loadWordmark() {
  wordmarkUri ??= readFile(join(process.cwd(), "public/brand/tikka-wordmark-reversed.svg")).then(
    (svg) => `data:image/svg+xml;base64,${svg.toString("base64")}`,
  );
  return wordmarkUri;
}

const mono = { fontFamily: "monospace", letterSpacing: 3, textTransform: "uppercase" as const };

/** Two token colours mixed, t of b (0 to 1): the image renderer has no color-mix(). */
export function mix(a: string, b: string, t: number): string {
  const rgb = (hex: string) => {
    const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})`;
}

/** A colour from a hex with some transparency: the image renderer has no color-mix(). */
export function alpha(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const DOT = { legendary: TOKENS.rarityLegendary, rare: TOKENS.gold, thank_you: TOKENS.rarityCommon } as const;

/**
 * The sealed wrapper as the claim page shows it (components/tikka/TikkaPack.tsx, `items`): the
 * business's colour, seal, name and place, and what's inside the drop. Tikka keeps the shape,
 * the tear strip and the stub. Drawn at `s` × the link-preview size.
 */
function Wrapper({ b, drop, s }: { b: Business; drop: PublicDrop; s: number }) {
  const on = b.onBrandColor;
  const { lines, more } = packLines(drop.items);
  const meta = [b.category, place(b.area, b.city)].filter(Boolean).join(" · ");
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", width: 340 * s, height: 476 * s, flexShrink: 0, color: on }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          height: 58 * s,
          padding: `0 ${22 * s}px`,
          background: b.brandColor,
          borderRadius: `${26 * s}px ${26 * s}px 0 0`,
          borderBottom: `${3 * s}px dashed ${alpha(on, 0.6)}`,
          fontSize: 13 * s,
          fontWeight: 800,
          ...mono,
          letterSpacing: 3 * s,
        }}
      >
        ← Tear here
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          flex: 1,
          padding: `${18 * s}px ${22 * s}px ${16 * s}px`,
          background: b.brandColor,
          borderRadius: `0 0 ${26 * s}px ${26 * s}px`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 76 * s,
            height: 76 * s,
            borderRadius: 76 * s,
            background: on,
            color: b.brandColor,
            fontSize: 26 * s,
            fontWeight: 800,
          }}
        >
          {b.initials}
        </div>
        <div style={{ display: "flex", marginTop: 10 * s, fontSize: 28 * s, fontWeight: 800, letterSpacing: -0.5 * s, textAlign: "center", lineHeight: 1.1 }}>{b.name}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 * s, marginTop: 6 * s, fontSize: 14 * s, fontWeight: 500, color: alpha(on, 0.86) }}>
          {meta}
          {b.verified && (
            <div style={{ display: "flex", padding: `${2 * s}px ${9 * s}px`, borderRadius: 99 * s, background: alpha(on, 0.16), color: on, fontWeight: 800, alignItems: "center", gap: 4 * s }}>
              <svg width={11 * s} height={11 * s} viewBox="0 0 24 24">
                <path d="M4 12.5l5 5L20 6.5" fill="none" stroke={on} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Verified
            </div>
          )}
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            marginTop: 14 * s,
            padding: `${12 * s}px ${14 * s}px`,
            gap: 8 * s,
            borderRadius: 14 * s,
            background: alpha(on, 0.12),
          }}
        >
          <div style={{ display: "flex", fontSize: 11 * s, fontWeight: 800, color: alpha(on, 0.8), ...mono, letterSpacing: 2 * s }}>Inside this offer</div>
          {lines.map((it) => (
            <div key={it.tier + it.reward} style={{ display: "flex", alignItems: "center", gap: 9 * s, fontSize: 16 * s, fontWeight: 800 }}>
              <div style={{ display: "flex", width: 10 * s, height: 10 * s, borderRadius: 10 * s, background: DOT[it.tier], flexShrink: 0 }} />
              <div style={{ display: "flex", flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{it.reward}</div>
              <div style={{ display: "flex", fontSize: 12 * s, fontWeight: 500, color: alpha(on, 0.8), flexShrink: 0 }}>{packCountLabel(it, drop.items)}</div>
            </div>
          ))}
          {more > 0 && <div style={{ display: "flex", paddingLeft: 19 * s, fontSize: 12 * s, color: alpha(on, 0.8) }}>and {count(more)} more inside</div>}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            width: "100%",
            marginTop: "auto",
            paddingTop: 10 * s,
            borderTop: `${1.5 * s}px dashed ${alpha(on, 0.4)}`,
            fontSize: 11 * s,
            fontWeight: 800,
            ...mono,
            letterSpacing: 2 * s,
          }}
        >
          <div style={{ display: "flex" }}>{count(drop.total)} Tikkas · limited</div>
          <div style={{ display: "flex", alignItems: "center", gap: 5 * s }}>
            <svg width={12 * s} height={12 * s} viewBox="0 0 24 24">
              <path d={SPARK} fill={TOKENS.gold} />
            </svg>
            Tikka
          </div>
        </div>
      </div>
    </div>
  );
}

export type Layout = "preview" | "status" | "square";
const SIZES: Record<Layout, { width: number; height: number }> = {
  preview: { width: 1200, height: 630 },
  status: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
};

export async function dropImage(b: Business, drop: PublicDrop, layout: Layout, link: string, download?: string): Promise<ImageResponse> {
  const loadedFonts = await loadFonts();
  // The reason to hurry, first and big: how many places, and the day it closes.
  const label = drop.status === "scheduled" ? `${count(drop.total)} places · opens ${shortDate(drop.startsAt)}` : `${count(drop.total)} places · closes ${shortDate(drop.endsAt)}`;
  const base = { width: "100%", height: "100%", display: "flex", background: TOKENS.night, color: TOKENS.onNight, fontFamily: "Bricolage" } as const;

  const art =
    layout === "preview" ? (
      <div style={{ ...base, alignItems: "center", padding: "0 90px", gap: 80 }}>
        <Wrapper b={b} drop={drop} s={1} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 800, color: TOKENS.gold, ...mono }}>{label}</div>
          <div style={{ display: "flex", fontSize: 66, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, marginTop: 18 }}>{b.name} has something for you</div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 500, color: TOKENS.onNightMuted, marginTop: 18 }}>
            {b.category} · {place(b.area, b.city)}
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 500, marginTop: 44 }}>Open the link to see your reward.</div>
        </div>
      </div>
    ) : (
      // Status and square: stacked and centred, with the link written out (images can't hold a tap).
      <div style={{ ...base, flexDirection: "column", alignItems: "center", justifyContent: "center", padding: layout === "status" ? "120px 80px" : "70px 80px", textAlign: "center" }}>
        <div style={{ display: "flex", fontSize: layout === "status" ? 44 : 32, fontWeight: 800, color: TOKENS.gold, ...mono }}>{label}</div>
        <div style={{ display: "flex", fontSize: layout === "status" ? 92 : 58, fontWeight: 800, lineHeight: 1.04, letterSpacing: -2, marginTop: 24, justifyContent: "center" }}>
          {b.name} has something for you
        </div>
        <div style={{ display: "flex", marginTop: layout === "status" ? 70 : 36 }}>
          <Wrapper b={b} drop={drop} s={layout === "status" ? 1.75 : 1.02} />
        </div>
        <div
          style={{
            display: "flex",
            marginTop: layout === "status" ? 80 : 34,
            padding: layout === "status" ? "26px 44px" : "18px 32px",
            borderRadius: 999,
            background: TOKENS.gold,
            color: TOKENS.night,
            fontSize: layout === "status" ? 40 : 30,
            fontWeight: 800,
          }}
        >
          {link}
        </div>
      </div>
    );

  return new ImageResponse(art, {
    ...SIZES[layout],
    fonts: loadedFonts,
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=300",
      ...(download ? { "Content-Disposition": `attachment; filename="${download}"` } : {}),
    },
  });
}

/** What the card image shows: the card's front and back, without the code (the image gets shared). */
export interface CardArt {
  tier: "legendary" | "rare" | "thank_you";
  /** One reward drops: the card's name, shown in gold instead of the tier. */
  name?: string;
  /** The business's colour: the engraved front without a photo, and (deepened) the back's ink. */
  brandColor?: string;
  reward: string;
  action?: string;
  serial: string;
  total: number;
  claimer: string;
  expiresAt: string;
  businessName: string;
  /** The business's code prefix: the code shows masked, "BB-•••••". */
  codePrefix: string;
  where: string;
  /** "usetikka.com/d/…" while the drop still has Tikkas, else undefined. */
  getYours?: string;
  /** The front's photo (their card photo, else their first work photo) and up to 3 more for the
   *  back's contact sheet; their logo for the seal. All optional: without them the front is engraved. */
  photo?: string;
  sheet?: string[];
  logo?: string;
  category?: string;
}

const TIER_NAME = { legendary: "Legendary", rare: "Rare", thank_you: "Thank-you" } as const;
const PIPS = { thank_you: 1, rare: 2, legendary: 3 } as const;

/** The revealed card (1080×1350), for the WhatsApp card message and "Share my Tikka": The Print
 *  (docs/REWARD_CARD.md), its photo front tilted behind its certificate back, on the night stage.
 *  Never the code (masked "BB-•••••") or the QR. */
export async function cardImage(c: CardArt): Promise<Response> {
  const [ink, wordmark, loadedFonts, serif, photo, logo, ...sheet] = await Promise.all([
    loadInkLockup(),
    loadWordmark(),
    loadFonts(),
    loadSerif(),
    c.photo ? toPngData(c.photo, 760) : null,
    c.logo ? toPngData(c.logo, 160, true) : null,
    ...(c.sheet ?? []).slice(0, 3).map((u) => toPngData(u, 300)),
  ]);
  const thumbs = sheet.filter((x): x is string => !!x);
  const s = 1.6;
  const W = Math.round(280 * s);
  const H = Math.round(392 * s);
  const biz = c.brandColor ?? TOKENS.brand;
  const bizInk = deepen(biz, 4.5);
  const till = new Date(c.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
  // The same foils as the card (tikka.css .tk-p-tier): a named card and Rare in gold, Legendary in
  // rainbow, Thank-you in pearl.
  const gold = `linear-gradient(120deg, ${mix(TOKENS.gold, TOKENS.ink, 0.45)} 0%, ${TOKENS.gold} 24%, ${mix(TOKENS.gold, TOKENS.surface, 0.65)} 42%, ${TOKENS.gold} 58%, ${mix(TOKENS.gold, TOKENS.ink, 0.4)} 100%)`;
  const foil =
    c.name || c.tier === "rare"
      ? gold
      : c.tier === "legendary"
        ? `linear-gradient(120deg, ${TOKENS.rarityLegendary} 0%, ${TOKENS.gold} 24%, ${mix(TOKENS.rarityCommon, TOKENS.surface, 0.6)} 44%, ${TOKENS.rarityLegendary} 64%, ${TOKENS.gold} 100%)`
        : `linear-gradient(120deg, ${mix(TOKENS.rarityCommon, TOKENS.ink, 0.45)} 0%, ${mix(TOKENS.rarityCommon, TOKENS.surface, 0.65)} 28%, ${TOKENS.surface} 44%, ${TOKENS.rarityCommon} 62%, ${mix(TOKENS.rarityCommon, TOKENS.ink, 0.3)} 100%)`;
  const serifFamily = serif.length ? "Fraunces" : "Bricolage";
  const initials = initialsFrom(c.businessName);
  const goldLine = alpha(TOKENS.gold, 0.75);
  const nameSize = c.businessName.length > 24 ? 22 : c.businessName.length > 15 ? 27 : 34;
  const rewardSize = c.reward.length > 40 ? 20 : c.reward.length > 26 ? 23 : 27;

  // The seal: a gold ring with their logo (or initials) on paper.
  const seal = (d: number) => (
    <div style={{ display: "flex", width: d, height: d, borderRadius: 999, padding: 3 * s, backgroundImage: `linear-gradient(135deg, ${mix(TOKENS.gold, TOKENS.ink, 0.4)}, ${TOKENS.gold} 35%, ${mix(TOKENS.gold, TOKENS.surface, 0.6)} 55%, ${TOKENS.gold} 75%, ${mix(TOKENS.gold, TOKENS.ink, 0.4)})`, boxShadow: "0 6px 16px rgba(0,0,0,.45)" }}>
      <div style={{ display: "flex", flex: 1, borderRadius: 999, background: TOKENS.surface, alignItems: "center", justifyContent: "center", border: `${0.8 * s}px solid ${bizInk}` }}>
        {logo ? (
          <div style={{ display: "flex", width: d * 0.62, height: d * 0.62, borderRadius: 999, overflow: "hidden" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={d * 0.62} height={d * 0.62} style={{ objectFit: "cover" }} alt="" />
          </div>
        ) : (
          <div style={{ display: "flex", color: bizInk, fontFamily: serifFamily, fontSize: d * 0.32 }}>{initials}</div>
        )}
      </div>
    </div>
  );

  const front = (
    <div style={{ position: "absolute", left: 46, top: 170, display: "flex", width: W, height: H, borderRadius: 18 * s, overflow: "hidden", background: biz, transform: "rotate(-9deg)", boxShadow: "0 40px 80px rgba(0,0,0,.5)" }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} width={W} height={H} style={{ position: "absolute", left: 0, top: 0, objectFit: "cover" }} alt="" />
      ) : (
        <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width={W} height={H} viewBox="0 0 280 392" style={{ position: "absolute", left: 0, top: 0 }}>
            {rosette(140, 150, 118, 3, 240).map((d, i) => (
              <path key={i} d={d} fill="none" stroke={alpha(TOKENS.surface, 0.3)} strokeWidth={0.45} />
            ))}
            {waveRings(140, 150, 40, 58, 4, 30).map((d, i) => (
              <path key={`r${i}`} d={d} fill="none" stroke={goldLine} strokeWidth={0.6} />
            ))}
          </svg>
          <div style={{ display: "flex", marginTop: -76 * s, color: TOKENS.surface, fontFamily: serifFamily, fontSize: 46 * s }}>{initials}</div>
        </div>
      )}
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex", backgroundImage: "linear-gradient(180deg, rgba(10,6,24,.55) 0%, rgba(10,6,24,0) 22%, rgba(10,6,24,0) 46%, rgba(10,6,24,.82) 80%, rgba(10,6,24,.94) 100%)" }} />
      <div style={{ position: "absolute", left: 10 * s, top: 10 * s, width: W - 20 * s, height: H - 20 * s, display: "flex", borderRadius: 12 * s, border: `${s}px solid ${goldLine}` }} />
      <div style={{ position: "absolute", left: 22 * s, right: 22 * s, top: 21 * s, display: "flex", justifyContent: "space-between", fontSize: 9 * s, ...mono, letterSpacing: 2 * s, color: mix(TOKENS.gold, TOKENS.surface, 0.45) }}>
        <div style={{ display: "flex" }}>{c.category ?? ""}</div>
        {c.serial && <div style={{ display: "flex" }}>No. {c.serial}</div>}
      </div>
      <div style={{ position: "absolute", left: 22 * s, right: 22 * s, bottom: 22 * s, display: "flex", flexDirection: "column", color: TOKENS.surface }}>
        <div style={{ display: "flex", fontSize: 8.5 * s, fontWeight: 800, letterSpacing: 2.5 * s, textTransform: "uppercase", color: TOKENS.gold }}>Edition of {count(c.total)}</div>
        <div style={{ display: "flex", marginTop: 6 * s, marginRight: 70 * s, fontFamily: serifFamily, fontSize: nameSize * s, lineHeight: 1.02, letterSpacing: -0.6 * s }}>{c.businessName}</div>
        <div style={{ display: "flex", marginTop: 8 * s, fontSize: 10.5 * s, fontWeight: 500, color: alpha(TOKENS.surface, 0.82) }}>{c.where}</div>
      </div>
      <div style={{ position: "absolute", right: 18 * s, bottom: 62 * s, display: "flex" }}>{seal(64 * s)}</div>
    </div>
  );

  const back = (
    <div style={{ position: "absolute", right: 46, top: 300, display: "flex", width: W, height: H, borderRadius: 18 * s, overflow: "hidden", background: TOKENS.surface, color: TOKENS.ink, transform: "rotate(4deg)", boxShadow: "0 50px 90px rgba(0,0,0,.55)" }}>
      <svg width={W} height={H} viewBox="0 0 280 392" style={{ position: "absolute", left: 0, top: 0 }}>
        {printWave().map((d, i) => (
          <path key={i} d={d} fill="none" stroke={bizInk} strokeWidth={0.5} strokeOpacity={0.45} />
        ))}
      </svg>
      {thumbs.length >= 2 && (
        <div style={{ position: "absolute", left: 20 * s, right: 20 * s, top: 20 * s, height: 54 * s, display: "flex", gap: 4 * s }}>
          {thumbs.map((t, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={t} width={Math.floor((W - 40 * s - 8 * s) / thumbs.length)} height={54 * s} style={{ objectFit: "cover", borderRadius: 3 * s }} alt="" />
          ))}
        </div>
      )}
      <div style={{ position: "absolute", left: 22 * s, right: 22 * s, top: (thumbs.length >= 2 ? 86 : 26) * s, bottom: 92 * s, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
        <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 * s }}>
          <div style={{ display: "flex", maxWidth: 180 * s, fontSize: 8.5 * s, fontWeight: 800, letterSpacing: 2 * s, textTransform: "uppercase", color: bizInk }}>{c.businessName} presents</div>
          {c.serial && <div style={{ display: "flex", flexShrink: 0, fontSize: 10 * s, ...mono, letterSpacing: s, color: mix(TOKENS.ink, TOKENS.surface, 0.62) }}>No. {c.serial}</div>}
        </div>
        <div style={{ display: "flex", marginBottom: 8 * s, fontFamily: serifFamily, fontStyle: "italic", fontSize: 17 * s, color: bizInk }}>
          {c.tier === "thank_you" && !c.name ? "Thank you for coming through" : "You got a reward!"}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 7 * s, height: 24 * s, padding: `0 ${11 * s}px`, borderRadius: 999, backgroundImage: foil, color: TOKENS.onGold, fontSize: 10 * s, fontWeight: 800, letterSpacing: 1.6 * s, textTransform: "uppercase" }}>
          {c.name ? (
            <div style={{ display: "flex", width: 6 * s, height: 6 * s, background: TOKENS.onGold, transform: "rotate(45deg)" }} />
          ) : (
            <div style={{ display: "flex", gap: 3 * s }}>
              {[0, 1, 2].map((i) => (
                <div key={i} style={{ width: 5 * s, height: 5 * s, borderRadius: 5 * s, background: TOKENS.onGold, opacity: i < PIPS[c.tier] ? 1 : 0.25 }} />
              ))}
            </div>
          )}
          {c.name ?? TIER_NAME[c.tier]}
        </div>
        <div style={{ display: "flex", marginTop: 9 * s, fontFamily: serifFamily, fontSize: rewardSize * s, lineHeight: 1.08, letterSpacing: -0.5 * s }}>{c.reward}</div>
        {c.action && <div style={{ display: "flex", marginTop: 5 * s, fontSize: 10.5 * s, fontWeight: 500, color: TOKENS.inkMuted }}>{c.action}</div>}
        <div style={{ display: "flex", alignItems: "baseline", gap: 7 * s, marginTop: "auto" }}>
          <div style={{ display: "flex", fontSize: 8 * s, fontWeight: 800, letterSpacing: 1.8 * s, textTransform: "uppercase", color: TOKENS.inkMuted }}>Reserved for</div>
          <div style={{ display: "flex", fontFamily: serifFamily, fontStyle: "italic", fontSize: 19 * s, borderBottom: `${s}px solid ${alpha(bizInk, 0.4)}`, padding: `0 ${6 * s}px ${s}px ${2 * s}px` }}>{c.claimer}</div>
        </div>
      </div>
      {/* The stub: the business's seal where the QR sits on the real card (the image never carries it). */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 90 * s, display: "flex", alignItems: "center", gap: 11 * s, padding: `${10 * s}px ${22 * s}px`, background: alpha(bizInk, 0.06), borderTop: `${s}px dashed ${alpha(bizInk, 0.55)}` }}>
        {seal(60 * s)}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 18 * s, ...mono, letterSpacing: 1.8 * s }}>{c.codePrefix}-•••••</div>
          <div style={{ display: "flex", fontSize: 10 * s, fontWeight: 500, color: TOKENS.inkMuted }}>
            {c.where} · use by {till}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 * s, marginTop: 3 * s, fontSize: 8.5 * s, fontWeight: 500, opacity: 0.55 }}>
            Made with
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ink} width={30 * s} height={9 * s} alt="" />
          </div>
        </div>
      </div>
      {/* The notches where the stub tears off. */}
      <div style={{ position: "absolute", left: -9 * s, bottom: 81 * s, width: 18 * s, height: 18 * s, borderRadius: 999, background: TOKENS.night, display: "flex" }} />
      <div style={{ position: "absolute", right: -9 * s, bottom: 81 * s, width: 18 * s, height: 18 * s, borderRadius: 999, background: TOKENS.night, display: "flex" }} />
    </div>
  );

  const art = (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: TOKENS.night, backgroundImage: `radial-gradient(70% 50% at 50% 45%, ${alpha(biz, 0.35)}, transparent 70%)`, color: TOKENS.onNight, fontFamily: "Bricolage" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={wordmark} width={146} height={51} style={{ marginTop: 56 }} alt="" />
      {front}
      {back}
      <div style={{ position: "absolute", left: 0, top: 1100, width: 1080, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 500, color: TOKENS.onNightMuted }}>{c.getYours ? "Every Tikka holds something. Get yours:" : "Every Tikka holds something."}</div>
        {c.getYours && <div style={{ display: "flex", marginTop: 18, padding: "16px 32px", borderRadius: 999, background: TOKENS.gold, color: TOKENS.night, fontSize: 30, fontWeight: 800 }}>{c.getYours}</div>}
      </div>
    </div>
  );

  // Drawn as PNG, sent as JPEG: with a photo the PNG is about 1 MB, the JPEG about 200 KB.
  const png = Buffer.from(await new ImageResponse(art, { width: 1080, height: 1350, fonts: [...loadedFonts, ...serif] }).arrayBuffer());
  const sharp = (await import("sharp")).default;
  const jpeg = await sharp(png).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      // The card can change state (used, expired) but the image only shows what doesn't.
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}

/** Link preview for a Tikka Studio case study (1200×630): the client, what we did, and the cover. */
export async function studioCaseImage(c: { client: string; title: string; label: string; cover: string | null }): Promise<ImageResponse> {
  const [wordmark, loadedFonts] = await Promise.all([loadWordmark(), loadFonts()]);
  // A cover in public/ is read from disk (the renderer won't fetch from our own host); Cloudinary is fetched.
  let cover: string | null = null;
  if (c.cover?.startsWith("/")) {
    const file = await readFile(join(process.cwd(), "public", c.cover)).catch(() => null);
    cover = file ? `data:image/jpeg;base64,${file.toString("base64")}` : null;
  } else if (c.cover) {
    cover = c.cover.includes("/video/upload/")
      ? c.cover.replace("/video/upload/", "/video/upload/so_2,w_560,h_630,c_fill,f_jpg,q_auto/").replace(/\.\w+$/, ".jpg")
      : c.cover.replace("/image/upload/", "/image/upload/w_560,h_630,c_fill,g_north,f_jpg,q_auto/");
  }
  const art = (
    <div style={{ width: "100%", height: "100%", display: "flex", background: TOKENS.night, color: TOKENS.onNight, fontFamily: "Bricolage" }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, padding: "0 70px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={wordmark} width={120} height={42} alt="" />
          <div style={{ display: "flex", fontSize: 38, fontWeight: 800, letterSpacing: -1 }}>Studio</div>
        </div>
        <div style={{ display: "flex", fontSize: 20, color: TOKENS.onNightMuted, marginTop: 44, ...mono }}>{c.label}</div>
        <div style={{ display: "flex", fontSize: 64, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, marginTop: 14 }}>{c.client}</div>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 500, color: TOKENS.onNightMuted, marginTop: 18 }}>{c.title}</div>
      </div>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} width={560} height={630} alt="" style={{ objectFit: "cover" }} />
      )}
    </div>
  );
  return new ImageResponse(art, { width: 1200, height: 630, fonts: loadedFonts, headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}

/**
 * "We now take bookings" for a business to post on its WhatsApp status (1080×1920) or Instagram
 * (1080×1080): its own colour, best photo, name and link. Customer-facing, so it's the business's
 * own brand, with no Tikka explanation (only a small "Book on usetikka.com" in the link itself).
 */
export async function bookingImage(
  b: { name: string; brandColor: string; onBrandColor: string; category: string; area: string; city: string; slug: string },
  photo: string | undefined,
  layout: "status" | "square",
  download?: string,
  preview = false,
): Promise<Response> {
  const loadedFonts = await loadFonts();
  const tall = layout === "status";
  const on = b.onBrandColor;
  const pic = photo ? await toPngData(photo) : null;
  const art = (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: b.brandColor, color: on, fontFamily: "Bricolage", padding: tall ? "110px 80px" : "64px 72px" }}>
      <div style={{ display: "flex", fontSize: tall ? 34 : 26, fontWeight: 800, letterSpacing: 4, textTransform: "uppercase", color: alpha(on, 0.8) }}>Now taking bookings</div>
      <div style={{ display: "flex", fontSize: tall ? 104 : 72, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2, marginTop: tall ? 24 : 14 }}>{b.name}</div>
      <div style={{ display: "flex", fontSize: tall ? 34 : 26, fontWeight: 500, marginTop: tall ? 18 : 10, color: alpha(on, 0.8) }}>
        {[b.category, place(b.area, b.city)].filter(Boolean).join(" · ")}
      </div>
      {pic ? (
        <div style={{ display: "flex", flex: 1, marginTop: tall ? 60 : 36, borderRadius: 36, overflow: "hidden", background: alpha(on, 0.12) }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the image renderer draws plain <img> */}
          <img src={pic} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      ) : (
        // No photo yet: the words carry it, centred in the space.
        <div style={{ display: "flex", flex: 1 }} />
      )}
      <div style={{ display: "flex", flexDirection: "column", marginTop: tall ? 60 : 36 }}>
        <div style={{ display: "flex", fontSize: tall ? 40 : 30, fontWeight: 500 }}>See our prices and pick a free time</div>
        <div
          style={{
            display: "flex",
            marginTop: tall ? 26 : 16,
            alignSelf: "flex-start",
            padding: tall ? "24px 40px" : "16px 30px",
            borderRadius: 999,
            background: on,
            color: b.brandColor,
            fontSize: tall ? 44 : 32,
            fontWeight: 800,
          }}
        >
          usetikka.com/{b.slug}
        </div>
      </div>
    </div>
  );
  // Drawn as PNG, then sent as JPEG: the full status picture is about 200 KB instead of 1.9 MB, and
  // the on-screen preview (?w=preview) about 300px wide and 30 to 50 KB, so it loads on weak data.
  const png = Buffer.from(await new ImageResponse(art, { ...SIZES[layout], fonts: loadedFonts }).arrayBuffer());
  const sharp = (await import("sharp")).default;
  const jpeg = preview
    ? await sharp(png).resize({ width: 300 }).jpeg({ quality: 72, mozjpeg: true }).toBuffer()
    : await sharp(png).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=300, s-maxage=3600",
      ...(download ? { "Content-Disposition": `attachment; filename="${download}"` } : {}),
    },
  });
}

/** A photo as data the image renderer can draw (it fetches nothing itself and reads PNG and JPEG, not WebP). */
async function toPngData(url: string, width = 1080, square = false): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const type = res.headers.get("content-type") ?? "";
    if (!square && /png|jpe?g/.test(type)) return `data:${type};base64,${buf.toString("base64")}`;
    const sharp = (await import("sharp")).default;
    const png = await sharp(buf).resize(square ? { width, height: width, fit: "cover" } : { width, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    return `data:image/jpeg;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}
