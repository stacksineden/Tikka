import type { CSSProperties } from "react";
import { bizSerif } from "@/components/business/fonts";
import { deepen } from "@/lib/color";
import { place } from "@/lib/format";
import { printWave } from "@/lib/print-wave";
import type { Business, CardBackground, Finish, Tier } from "@/lib/types";
import { Spark } from "./glyphs";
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
 * The reward card, "The Print" (docs/REWARD_CARD.md, built 20 Dec 2026): a numbered print from the
 * business on textured paper. The front frames the card background the business chose (photo,
 * pattern or colour) with its round stamp and its name in Fraunces; the back says what they got, the
 * code and a QR for the counter. Stateless: the parent drives motion with classes (tk-rising,
 * is-charging, is-flipped, is-revealed), unchanged from the card reference.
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
  const serial = reveal?.serial ? `No. ${reveal.serial}` : "No. ••••";

  return (
    <div className={`tk-cardwrap ${bizSerif.variable} ${className}`} style={{ ...bizStyle(face), "--tk-rar": rarColor } as CSSProperties}>
      <div className="tk-shadow" />
      <div className="tk-glow" />
      <div className="tk-glow-rar" />
      <div className="tk-tilt">
        <div className="tk-shake">
          <div className="tk-inner">
            <div className="tk-face tk-front tk-paper">
              <CardFrame face={face} />
              <Stamp face={face} className="tk-p-stamp" />
              <div className="tk-p-info">
                <div className="tk-p-name" data-len={nameLength(face.name)}>
                  {face.name}
                </div>
                <div className="tk-p-meta">
                  {face.category} · {place(face.area, face.city)}
                </div>
              </div>
              <div className="tk-p-foot">
                <span>{claimedBy ? `For ${claimedBy}` : serial}</span>
                <span>Edition of {total}</span>
              </div>
              <div className="tk-p-edge" />
            </div>

            <div className="tk-face tk-back tk-paper">
              {reveal && (
                <>
                  <svg className="tk-p-wave" viewBox="0 0 280 392" fill="none" aria-hidden="true">
                    {WAVE.map((d, i) => (
                      <path key={i} d={d} />
                    ))}
                  </svg>
                  <div className="tk-p-in">
                    <div className="tk-p-top">
                      <div>
                        <div className="tk-p-rule" />
                        <div className="tk-p-pres">{face.name} presents</div>
                      </div>
                      <span className="tk-p-pressed">{serial}</span>
                    </div>
                    <TierPill tier={reveal.tier} name={reveal.name} />
                    <div className="tk-p-reward">{reveal.reward}</div>
                    {reveal.instruction ? (
                      <div className="tk-p-terms">{reveal.instruction}</div>
                    ) : (
                      reveal.terms && <div className="tk-p-terms">Only if: {reveal.terms}</div>
                    )}
                    <div className="tk-p-for">for {reveal.claimer}</div>
                    <div className="tk-p-scan">
                      {reveal.qr && <div className="tk-p-qr" aria-hidden="true" dangerouslySetInnerHTML={{ __html: reveal.qr }} />}
                      <div>
                        <b>{reveal.code}</b>
                        <small>
                          Show at the counter.
                          <br />
                          Use by {reveal.expiry}
                        </small>
                      </div>
                    </div>
                    <div className="tk-p-made">
                      Made with
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/brand/tikka-lockup-mono-ink.svg" alt="Tikka" width={34} height={10} />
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

/** The framed picture: the card background the business chose in card setup. */
function CardFrame({ face }: { face: CardFace }) {
  const background = face.background ?? { type: "color" };
  if (background.type === "photo")
    return (
      <div className="tk-p-frame" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={background.url} alt="" />
      </div>
    );
  return (
    <div className="tk-p-frame tk-p-frame--plain" aria-hidden="true">
      {background.type === "pattern" ? (
        <div className={`tk-pattern tk-pattern--${background.pattern}`} />
      ) : (
        <>
          <div className="tk-blob" style={{ width: 190, height: 190, right: -56, top: -66, background: "color-mix(in srgb, var(--on-biz) 14%, transparent)" }} />
          <div className="tk-blob" style={{ width: 120, height: 120, left: -38, bottom: -28, background: "rgba(0,0,0,.14)" }} />
          <div className="tk-blob" style={{ width: 28, height: 28, right: 66, bottom: 56, background: "color-mix(in srgb, var(--on-biz) 40%, transparent)" }} />
        </>
      )}
      <span className="tk-p-ini">{face.initials}</span>
      <span className="tk-p-cat">{face.category}</span>
    </div>
  );
}

/** A fine wavy border, like a banknote's edge: worked out once. */
const WAVE = printWave();

/** Longer names step down in size so they stay on two lines beside the stamp. */
function nameLength(name: string): "m" | "l" | undefined {
  return name.length > 22 ? "l" : name.length > 14 ? "m" : undefined;
}
