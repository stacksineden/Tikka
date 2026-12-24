import type { CSSProperties } from "react";
import "./hero-phones.css";

// The homepage hero's picture (24 Dec 2026): one story on real Tikka screens. A customer books a makeup
// artist and it lands on the owner's Today; then someone books a photographer and it lands on theirs.
// On phones one screen is in view at a time and they swap; on wide screens all three show. Both studios
// are made up, and so is everyone in them. CSS only. The screens come from /dev/hero/page/[who] and
// /dev/hero/today: 390 x 844, and m-*.webp at 390 x 700 for phones.

/* eslint-disable @next/next/no-img-element */

type Point = [x: number, y: number];

const tap = (at: number, wide: Point, phone: Point) =>
  ({ "--at": `${at}s`, "--tx": `${wide[0]}%`, "--ty": `${wide[1]}%`, "--mx": `${phone[0]}%`, "--my": `${phone[1]}%` }) as CSSProperties;

// Hidden pictures still download, so below 1024px, where the solo panel isn't shown, it asks for nothing.
const NOTHING = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

function Screen({ base, name, className, solo }: { base: string; name: string; className: string; solo?: boolean }) {
  if (solo)
    return (
      <picture className={className}>
        <source media="(max-width: 1023px)" srcSet={NOTHING} />
        <img src={`${base}/m-${name}.webp`} alt="" decoding="async" />
      </picture>
    );
  return (
    <picture className={className}>
      <source media="(max-width: 899px)" srcSet={`${base}/m-${name}.webp`} />
      <img src={`${base}/${name}.webp`} alt="" decoding="async" fetchPriority={name === "glow-page" ? "auto" : "low"} />
    </picture>
  );
}

function Customer({ base, solo, who, className, book, time }: { base: string; solo?: boolean; who: string; className: string; book: [Point, Point]; time: [Point, Point] }) {
  return (
    <div className={`hp-phone hp-c ${className}`}>
      <div className="hp-body">
        <div className="hp-scr">
          {["page", "services", "times", "picked", "pay"].map((f, i) => (
            <Screen key={f} base={base} solo={solo} name={`${who}-${f}`} className={`f${i + 1}`} />
          ))}
          <i className="hp-tap" style={tap(2.85, ...book)} />
          <i className="hp-tap" style={tap(4.2, ...time)} />
          <i className="hp-tap" style={tap(5.1, [81, 95], [82, 95])} />
          <i className="hp-tap" style={tap(6.4, [68, 95], [70, 94])} />
        </div>
      </div>
    </div>
  );
}

function Push({ at, title, body }: { at: number; title: string; body: string }) {
  return (
    <div className="hp-push" data-theme="light" style={{ "--at": `${at}s` } as CSSProperties}>
      <img src="/brand/tikka-app-icon-192.png" alt="" width={36} height={36} />
      <b>{title}</b>
      <span>{body}</span>
    </div>
  );
}

/** solo: one phone at a time at every size, for the panel beside the sign-in and sign-up forms. */
export function HeroPhones({ base, solo }: { base: string; solo?: boolean }) {
  return (
    <div className={solo ? "hp hp-solo" : "hp"} role="img" aria-label="Tikka at work: a customer picks a time and pays the deposit on a makeup artist's page and it shows on the owner's phone, then the same for a photographer.">
      <p className="hp-cap c1">Your customer books and pays</p>
      <p className="hp-cap c2">You see it straight away</p>
      <div className="hp-stack">
        <Customer base={base} solo={solo} who="glow" className="hp-l" book={[[83, 73], [83, 84]]} time={[[18.5, 40], [19, 48]]} />
        <Customer base={base} solo={solo} who="imole" className="hp-r" book={[[13, 53], [13, 50]]} time={[[50, 46], [50, 56]]} />
        <div className="hp-phone hp-m">
          <div className="hp-body">
            <div className="hp-scr">
              {["glow-before", "glow-after", "imole-before", "imole-after"].map((f, i) => (
                <Screen key={f} base={base} solo={solo} name={f} className={`m${i + 1}`} />
              ))}
              <Push at={7.5} title="Bisi just booked" body="Creative glam, today 1:00pm. ₦10,500 deposit paid" />
              <Push at={18.4} title="Kunle just booked" body="Birthday portraits, today 3:00pm. ₦18,000 deposit paid" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
