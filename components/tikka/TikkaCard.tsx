import type { CSSProperties } from "react";
import { bizSerif } from "@/components/business/fonts";
import { deepen } from "@/lib/color";
import { place } from "@/lib/format";
import { smallOf } from "@/lib/media-path";
import { rosette, waveRings } from "@/lib/guilloche";
import { printWave } from "@/lib/print-wave";
import type { Business, CardBackground, Finish, Tier } from "@/lib/types";
import { Spark, Star, Tick } from "./glyphs";
import { TIER_LABEL, TIER_VAR } from "./RarityBadge";
import "./tikka.css";

export interface CardFace {
  name: string;
  initials: string;
  category: string;
  area: string;
  city: string;
  brandColor: string;
  onBrandColor: string;
  verified?: boolean;
  rating?: number;
  reviewCount?: number;
  tagline?: string;
  logoUrl?: string;
  background?: CardBackground;
  /** Their work photos, for the front (when they chose no card photo) and the back's contact sheet:
   *  `large` the phone copy, `thumb` the 400px one, `tone` its main colour (shown while it loads). */
  photos?: { large: string; thumb: string; tone?: string }[];
}

/** Up to 4 of the business's work photos (never videos), in their page's order. */
export function cardPhotos(b: Pick<Business, "portfolio">): CardFace["photos"] {
  return (b.portfolio ?? [])
    .filter((p) => p.kind !== "video" && p.url && p.thumbUrl)
    .slice(0, 4)
    .map((p) => ({ large: smallOf(p.url) ?? p.url, thumb: p.thumbUrl, tone: p.tone }));
}

export function faceFromBusiness(b: Business): CardFace {
  return {
    name: b.name,
    initials: b.initials,
    category: b.category,
    area: b.area,
    city: b.city,
    brandColor: b.brandColor,
    onBrandColor: b.onBrandColor,
    verified: b.verified,
    rating: b.rating,
    reviewCount: b.reviewCount,
    tagline: b.tagline,
    logoUrl: b.logoUrl,
    background: b.background,
    photos: cardPhotos(b),
  };
}

export interface CardReveal {
  tier: Tier;
  reward: string;
  code: string;
  expiry: string;
  serial: string;
  claimer: string;
  /** Action cards: what to do, e.g. "Follow @glowstudio on Instagram and show it at the counter". */
  instruction?: string;
  /** The reward's condition, one small line under it: "When you book makeup at ₦20,000". */
  terms?: string;
  /** One reward drops: the card's name ("Welcome", "Bridal VIP"), shown in gold where the tier was. */
  name?: string;
  /** The counter QR as an SVG string (lib/qr.ts, made on the server). Never in the share image. */
  qr?: string;
}

export function bizStyle(face: Pick<CardFace, "brandColor" | "onBrandColor">): CSSProperties {
  return { "--biz": face.brandColor, "--on-biz": face.onBrandColor, "--biz-ink": deepen(face.brandColor, 4.5) } as CSSProperties;
}

/**
 * The reward card, "The Print" (docs/REWARD_CARD.md, built 20 Dec 2026; made premium 21 Dec 2026).
 * Front: a collector's card from the business. With a photo (their card background, else their
 * first work photo) it runs full bleed under a gold hairline frame, with a foil seal and a slow
 * holographic sheen; without one, an engraved guilloché rosette in their colour around their
 * monogram. Back: a certificate on paper with a contact sheet of their work, the reward, "Reserved
 * for", and a torn-off stub with the counter QR. Stateless: the parent drives motion with classes
 * (tk-rising, is-charging, is-flipped, is-revealed), unchanged from the card reference.
 */
export function TikkaCard({
  face,
  total,
  claimedBy,
  reveal,
  className = "",
}: {
  face: CardFace;
  total: number;
  /** Kept for callers; The Print has no tier finishes. */
  finish?: Finish;
  claimedBy?: string;
  reveal?: CardReveal;
  className?: string;
}) {
  // A named card glows gold; an older tiered card glows its tier's colour.
  const rarColor = reveal ? (reveal.name ? "var(--gold)" : TIER_VAR[reveal.tier]) : "var(--gold)";
  const no = reveal?.serial ? `Nº ${reveal.serial}` : "Nº ••••";
  const hero = heroOf(face);
  const sheet = (face.photos ?? []).filter((p) => p.thumb !== hero).slice(0, 3);

  return (
    <div className={`tk-cardwrap ${bizSerif.variable} ${className}`} style={{ ...bizStyle(face), "--tk-rar": rarColor } as CSSProperties}>
      <div className="tk-shadow" />
      <div className="tk-glow" />
      <div className="tk-glow-rar" />
      <div className="tk-tilt">
        <div className="tk-shake">
          <div className="tk-inner">
            <div className="tk-face tk-front tk-lux" data-kind={hero ? "photo" : "plain"}>
              {hero ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="tk-l-photo" src={hero} alt="" />
              ) : (
                <Engraved face={face} />
              )}
              <div className="tk-l-shade" />
              <div className="tk-l-frame" />
              <div className="tk-l-top">
                <span>{face.category}</span>
                <span>
                  {no} / {total}
                </span>
              </div>
              <div className="tk-l-bottom">
                <div className="tk-l-kicker">{claimedBy ? `For ${claimedBy}` : `Edition of ${total}`}</div>
                <div className="tk-l-name" data-len={nameLength(face.name)}>
                  {face.name}
                </div>
                <div className="tk-l-place">
                  <span>{place(face.area, face.city)}</span>
                  {face.rating ? (
                    <span className="tk-l-rating">
                      <Star />
                      {face.rating.toFixed(1)}
                    </span>
                  ) : null}
                  {face.verified && (
                    <span className="tk-l-verified">
                      <Tick />
                      Verified
                    </span>
                  )}
                </div>
              </div>
              <Seal face={face} className="tk-l-seal" />
              <div className="tk-l-sheen" />
            </div>

            <div className="tk-face tk-back tk-paper tk-cert">
              {reveal && (
                <>
                  <svg className="tk-p-wave" viewBox="0 0 280 392" fill="none" aria-hidden="true">
                    {WAVE.map((d, i) => (
                      <path key={i} d={d} />
                    ))}
                  </svg>
                  <svg className="tk-c-mark" viewBox="0 0 200 200" fill="none" aria-hidden="true">
                    {MARK.map((d, i) => (
                      <path key={i} d={d} />
                    ))}
                  </svg>
                  {sheet.length >= 2 ? (
                    <div className="tk-c-sheet" aria-hidden="true">
                      {sheet.map((p) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={p.thumb} src={p.thumb} alt="" style={p.tone ? { background: p.tone } : undefined} />
                      ))}
                    </div>
                  ) : null}
                  <div className="tk-c-body" data-sheet={sheet.length >= 2 ? "on" : undefined}>
                    <div className="tk-c-top">
                      <span className="tk-c-pres">{face.name} presents</span>
                      <span className="tk-p-pressed">{no}</span>
                    </div>
                    <div className="tk-c-got">{reveal.tier === "thank_you" && !reveal.name ? "Thank you for coming through" : "You got a reward!"}</div>
                    <TierPill tier={reveal.tier} name={reveal.name} />
                    <div className="tk-c-reward" data-len={rewardLength(reveal.reward)}>
                      {reveal.reward}
                    </div>
                    {reveal.instruction ? (
                      <div className="tk-p-terms">{reveal.instruction}</div>
                    ) : (
                      reveal.terms && <div className="tk-p-terms">Only if: {reveal.terms}</div>
                    )}
                    <div className="tk-c-for">
                      <small>Reserved for</small>
                      <span>{reveal.claimer}</span>
                    </div>
                  </div>
                  <div className="tk-c-stub">
                    {reveal.qr && <div className="tk-p-qr" aria-hidden="true" dangerouslySetInnerHTML={{ __html: reveal.qr }} />}
                    <div className="tk-c-code">
                      <b>{reveal.code}</b>
                      <small>Show at the counter · use by {reveal.expiry}</small>
                      <span className="tk-p-made">
                        Made with
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/brand/tikka-lockup-mono-ink.svg" alt="Tikka" width={34} height={10} />
                      </span>
                    </div>
                  </div>
                  <div className="tk-p-edge" />
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The photo the front runs: the card background they chose, else their first work photo. */
function heroOf(face: CardFace): string | undefined {
  if (face.background?.type === "photo") return face.background.url;
  if (face.background?.type === "pattern") return undefined;
  return face.photos?.[0]?.large;
}

/** No photo: their colour, engraved like a banknote, with their monogram in the rosette. */
function Engraved({ face }: { face: CardFace }) {
  const pattern = face.background?.type === "pattern" ? face.background.pattern : undefined;
  return (
    <div className="tk-l-engraved" aria-hidden="true">
      {pattern && <div className={`tk-pattern tk-pattern--${pattern}`} />}
      <svg viewBox="0 0 280 392" fill="none">
        {ROSETTE.map((d, i) => (
          <path key={i} d={d} />
        ))}
        {RINGS.map((d, i) => (
          <path key={`r${i}`} d={d} className="tk-l-ring" />
        ))}
      </svg>
      <span className="tk-l-mono">{face.initials}</span>
    </div>
  );
}

/** The foil seal on the front: a ring with the business's name, its logo or initials inside. */
function Seal({ face, className }: { face: CardFace; className: string }) {
  return (
    <div className={className} aria-hidden="true">
      <Stamp face={face} className="tk-p-stamp tk-l-seal-in" />
    </div>
  );
}

/** The card's name in gold with a spark, or (older drops) the tier word with its pips, as foil. */
function TierPill({ tier, name }: { tier: Tier; name?: string }) {
  if (name)
    return (
      <span className="tk-p-tier" data-foil="name">
        <Spark />
        {name}
      </span>
    );
  const pips = tier === "legendary" ? 3 : tier === "rare" ? 2 : 1;
  return (
    <span className="tk-p-tier" data-foil={tier}>
      <span className="tk-p-pips" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <i key={i} className={i < pips ? "on" : undefined} />
        ))}
      </span>
      {TIER_LABEL[tier]}
    </span>
  );
}

/** The business's round stamp: its name and city around the ring, its logo or initials inside. */
export function Stamp({ face, className }: { face: Pick<CardFace, "name" | "city" | "initials" | "logoUrl">; className: string }) {
  const ring = `${face.name} · ${face.city} · `.toUpperCase();
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox="0 0 80 80" fill="none" stroke="currentColor">
        <defs>
          <path id={`tk-ring-${face.initials}`} d="M 10 40 a 30 30 0 1 1 60 0 a 30 30 0 1 1 -60 0" />
        </defs>
        <circle cx="40" cy="40" r="37" strokeWidth="1.6" />
        <circle cx="40" cy="40" r="25" strokeWidth=".8" />
        <text fontSize="6" letterSpacing="1.2" fontWeight="700" fill="currentColor" stroke="none" fontFamily="var(--font-mono)">
          <textPath href={`#tk-ring-${face.initials}`} textLength="184" lengthAdjust="spacing">
            {ring.repeat(Math.max(1, Math.ceil(40 / ring.length)))}
          </textPath>
        </text>
        {!face.logoUrl && (
          <text x="40" y="46" textAnchor="middle" fontSize="18" fill="currentColor" stroke="none" fontFamily="var(--font-biz-serif), serif">
            {face.initials}
          </text>
        )}
      </svg>
      {face.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={face.logoUrl} alt="" width={36} height={36} />
      )}
    </div>
  );
}

/** A fine wavy border, like a banknote's edge, and the engraved rosettes: worked out once. */
const WAVE = printWave();
const ROSETTE = rosette(140, 150, 118, 3, 240);
const RINGS = waveRings(140, 150, 40, 58, 4, 30);
const MARK = rosette(100, 100, 92, 2, 200);

/** Longer names step down in size so they stay on two lines. */
function nameLength(name: string): "m" | "l" | undefined {
  return name.length > 24 ? "l" : name.length > 15 ? "m" : undefined;
}

/** Longer rewards step down so three lines fit above the stub. */
function rewardLength(reward: string): "m" | "l" | undefined {
  return reward.length > 40 ? "l" : reward.length > 26 ? "m" : undefined;
}
