import "./styles.css";
import "./luxe.css";
import "./soft.css";
import "./portfolio.css";
import "./film.css";
import "./collection.css";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { ShareButton } from "@/components/business/ShareButton";
import { actionHref } from "@/components/tikka/ActionIcon";
import { priceText } from "@/lib/page";
import { collectionLine, type ShownCollection } from "@/lib/portfolio";
import { hasPlus } from "@/lib/plus";
import type { Business } from "@/lib/types";
import { StyleMotion } from "./StyleMotion";
import { StyleViewer } from "./StyleViewer";
import { coverUrl, MadeWith, nameSize, pad, Pic, StickyBar, ViewTile, Words } from "./data";

// One collection on its own page (usetikka.com/<business>/work/<collection>) in the business page's
// own style: Luxe, Soft studio, Minimal portfolio or Film. The link a business shares to show only
// that work, with Book for the service it's tied to, Share, every photo (tap for full screen) and
// the other collections. The look comes from the style's own colours (collection.css maps them).

export type CollectionLook = "luxe" | "soft" | "portfolio" | "film";

const PREFIX: Record<CollectionLook, string> = { luxe: "lx", soft: "sf", portfolio: "pf", film: "fm" };

export function StyleCollection({ look, b, c, others, book, bookAttrs = {}, bookLabel, url, where, q = "" }: { look: CollectionLook; b: Business; c: ShownCollection; others: ShownCollection[]; book: string | null; bookAttrs?: Record<string, string>; bookLabel: string; url: string; where: string; /** "?preview=<style>" while the owner tries a style on. */ q?: string }) {
  const style = { "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties;
  const n = c.photos.length;
  const p = PREFIX[look];
  const bookProps = book ? { href: book, target: "_blank", rel: "noopener noreferrer", ...bookAttrs } : {};
  const wa = b.actions.find((a) => a.kind === "whatsapp");

  return (
    <div id="biz" data-theme="light" className={`st st-${look} sc`} style={style}>
      <StyleMotion />
      <StyleViewer cls={p} />

      <header className="sc-top">
        <Link href={`/${b.slug}${q}#work`} className="sc-back">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{b.name}</span>
        </Link>
        {book && (
          <a {...bookProps} className="sc-pill">
            Book
          </a>
        )}
      </header>

      {/* The cover, full width, with the name over a deep shade. */}
      <section className="sc-hero" aria-labelledby="sc-name">
        <div className="sc-hero-media">
          <Pic url={coverUrl(c)} tone={c.cover.tone} sizes="100vw" eager par={0.16} />
        </div>
        <div className="sc-hero-shade" aria-hidden="true" />
        <div className="sc-wrap sc-hero-in">
          <p className="sc-kicker sc-in">
            Collection <span aria-hidden="true">·</span> {b.name}
          </p>
          <h1 id="sc-name" className="sc-h1" style={{ fontSize: nameSize(c.name, { fill: 86, max: 170, em: 0.5, vw: 17 }) }}>
            <Words text={c.name} />
          </h1>
          <p className="sc-line sc-in" style={{ "--d": 3 } as React.CSSProperties}>
            {n} {n === 1 ? "photo" : "photos"} · {where}
          </p>
          <div className="sc-row sc-in" style={{ "--d": 4 } as React.CSSProperties}>
            {book && (
              <a {...bookProps} className="sc-btn sc-btn-solid">
                {bookLabel} <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            )}
            <ShareButton url={url} title={`${c.name} · ${b.name}`} className="sc-btn sc-btn-line" />
          </div>
        </div>
      </section>

      {c.service && (
        <div className="sc-wrap">
          <div className="sc-svc" data-reveal="">
            <div>
              <p className="sc-kicker">Book this look</p>
              <p className="sc-svc-name">{c.service.name}</p>
              {c.service.description && <p className="sc-svc-about">{c.service.description}</p>}
            </div>
            <div className="sc-svc-r">
              {c.service.priceKind !== "ask" && c.service.price !== null && <p className="sc-svc-price">{priceText(c.service)}</p>}
              {book && (
                <a {...bookProps} className="sc-link">
                  {bookLabel} <ArrowRight size={16} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Every photo, in its own shape. */}
      <section className="sc-wrap sc-grid-wrap" aria-label={`${c.name} photos`}>
        <div className="sc-grid">
          {c.photos.map((ph, i) => (
            <figure key={ph.id} data-reveal="" style={{ "--i": i % 3 } as React.CSSProperties}>
              <ViewTile p={ph} set="coll" sizes="(min-width: 900px) 33vw, 50vw" label={`${i + 1} of ${n}`} className="sc-tile" keepShape />
              <figcaption>
                <span>{ph.caption ?? ""}</span>
                <span className="sc-n">
                  {pad(i + 1)} / {pad(n)}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* The other collections and the full page. */}
      <section className="sc-wrap sc-more" aria-labelledby="sc-more-h">
        <h2 id="sc-more-h" className="sc-h2" data-reveal="words">
          <Words text={others.length ? `More from ${b.name}` : `See all of ${b.name}`} />
        </h2>
        {others.length > 0 && (
          <ul className="sc-others">
            {others.map((o, i) => (
              <li key={o.id} data-reveal="" style={{ "--i": i % 3 } as React.CSSProperties}>
                <Link href={`/${b.slug}/work/${o.slug}${q}`} className="sc-other">
                  <span className="sc-other-img">
                    <Pic url={coverUrl(o)} tone={o.cover.tone} sizes="(min-width: 900px) 25vw, 60vw" />
                  </span>
                  <span className="sc-other-t">
                    <b>{o.name}</b>
                    <small>{collectionLine(o)}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/${b.slug}${q}`} className="sc-link sc-full" data-reveal="">
          See the full page <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>

      <footer className="sc-foot">
        <span>
          © {b.name} · {where}
        </span>
        {!hasPlus(b) && <MadeWith className="sc-made" />}
      </footer>

      <StickyBar cls={p} book={book} bookProps={bookProps} wa={wa ? actionHref("whatsapp", wa.value) : undefined} label={bookLabel} />
    </div>
  );
}
