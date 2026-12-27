import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { NotifyMe } from "@/components/market/NotifyMe";
import { claimMode } from "@/lib/claim-mode";
import { ACTION_LABEL, ActionIcon, actionHref } from "@/components/tikka/ActionIcon";
import { clockTime, count, naira, place, shortDate } from "@/lib/format";
import { chatLink, focalPosition, heroHeadline, priceText, QUOTE_PRICE, servicesByGroup, showsLocation, whereLine, type PageDrop } from "@/lib/page";
import { collectionLine, coverStill, portfolioView } from "@/lib/portfolio";
import { photoSrcSet, smallOf } from "@/lib/media-path";
import { blurProps } from "@/lib/blur";
import { isSocial } from "@/lib/social";
import { formatTime } from "@/lib/setup";
import type { OpeningHours, PortfolioPhoto } from "@/lib/types";
import type { PhotoPageProps } from "@/components/business/photo/PhotoPage";

// Shared by the four newer page styles (Luxe, Soft studio, Minimal portfolio, Film; prototypes in
// design/page-styles/). Same props as the gallery and the same content as the editorial page,
// worked out once here, so each style is only its own markup and CSS.

export type StylePageProps = PhotoPageProps;

export type StyleService = ReturnType<typeof pageData>["services"][number];

export function pageData({ b, reviews, serviceLinks, deposits, sheet, sections, preview, budget }: StylePageProps) {
  const page = b.page ?? {};
  const photos = b.portfolio.filter((p) => p.kind !== "video");
  const hero = page.heroImageUrl ?? photos.find((p) => !p.width || p.width >= (p.height ?? 0))?.url ?? photos[0]?.url;
  const work = portfolioView(b);
  const q = preview ? `?preview=${preview}` : "";
  const collections = work.collections.map((c) => ({ ...c, href: `/${b.slug}/work/${c.slug}${q}`, line: collectionLine(c) }));
  const call = b.actions.find((a) => a.kind === "call");
  const services = b.services.map((s, i) => {
    const price = s.quote ? "" : s.priceKind === "ask" || s.price === null ? "" : priceText(s);
    const link = serviceLinks[i];
    const deposit = s.id ? deposits[s.id] : undefined;
    // The service's own photo, else the cover of the collection it's tied to.
    const tied = work.collections.find((c) => c.service && c.service.name === s.name);
    const img = s.imageUrl ? { url: s.imageUrl, focal: s.focal ?? { x: 0.5, y: 0.3 } } : tied ? { url: coverUrl(tied), focal: { x: 0.5, y: 0.4 }, tone: tied.cover.tone } : null;
    return {
      key: s.id ?? `${s.name}-${i}`,
      name: s.name.trim().replace(/[\s,.;:–—-]+$/, ""),
      group: s.group?.trim() || "",
      price: s.quote ? QUOTE_PRICE : price || "Price on request",
      /** "Get a quote" for a quote service, else "Book". */
      action: s.quote ? "Get a quote" : "Book",
      duration: s.duration ?? "",
      description: s.description?.trim() ?? "",
      img,
      /** The service's own name when it takes a client's budget (BudgetAsk). */
      budget: budget?.includes(s.name) ? s.name : null,
      depositLine: deposit ? `${naira(deposit / 100)} deposit to book` : "",
      // The booking sheet opens from these (BookingFlow / CalendarSheet listen for [data-book]); a quote
      // service opens Get a quote ([data-quote], QuoteRequestSheet).
      linkProps: link
        ? { href: link, target: "_blank", rel: "noopener noreferrer", ...(s.quote ? { "data-quote": "", "data-quote-name": s.name } : sheet ? { "data-book": "", "data-book-id": s.id, "data-book-name": s.name, "data-book-price": price } : {}) }
        : null,
    };
  });
  const groups = servicesByGroup(services);
  const loc = place(b.area, b.city);
  const visible = reviews.filter((r) => r.status !== "hidden");
  return {
    page,
    photos,
    hero,
    heroPos: page.heroImageUrl ? focalPosition(page.heroFocal) : "50% 40%",
    collections,
    /** Photos and videos in no collection ("More work"). */
    rest: work.rest,
    services,
    /** Services in their groups; one unnamed group when there are none. */
    groups,
    /** Group names when there's more than one (the tabs). */
    tabs: groups.length > 1 ? groups.map((g) => g.name) : [],
    // Reviews with words first, then stars only; six at most, as on the editorial page.
    reviews: [...visible.filter((r) => r.text?.trim()), ...visible.filter((r) => !r.text?.trim())].slice(0, 6),
    rating: b.rating ? { value: b.rating.toFixed(1), count: b.reviewCount, label: `${count(b.reviewCount)} ${b.reviewCount === 1 ? "review" : "reviews"}` } : null,
    statement: heroHeadline(b),
    intro: page.subline?.trim() || `Welcome to ${b.name}.`,
    where: showsLocation(b) ? loc : whereLine(b),
    whereLine: whereLine(b),
    address: b.address?.trim() || "",
    loc,
    mapsHref: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address || `${b.name}, ${loc}`)}`,
    waHref: chatLink(b) ?? undefined,
    callHref: call ? actionHref("call", call.value) : undefined,
    socials: b.actions.filter((a) => isSocial(a.kind)).map((a) => ({ kind: a.kind, href: actionHref(a.kind, a.value), label: ACTION_LABEL[a.kind] })),
    hours: b.hours ? hoursRows(b.hours) : [],
    rules: b.bookingRules ?? [],
    faqs: sections.has("faqs") ? (page.faqs ?? []) : [],
    team: sections.has("team") ? (page.team ?? []) : [],
    text: sections.has("text") ? { title: page.textTitle!, body: page.textBody! } : null,
    initials: b.initials,
    nav: [
      sections.has("about") && ["About", "#about"],
      sections.has("services") && ["Services", "#services"],
      sections.has("portfolio") && ["Work", "#work"],
      sections.has("reviews") && ["Reviews", "#reviews"],
      (sections.has("location") || b.hours) && ["Visit", "#visit"],
    ].filter(Boolean) as [string, string][],
    style: { "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties,
  };
}

export type PageData = ReturnType<typeof pageData>;
export type StyleCollection = PageData["collections"][number];

export const coverUrl = coverStill;

function hoursRows(h: OpeningHours): [string, string][] {
  const fmt = (d: OpeningHours["weekdays"]) => (d.open ? `${formatTime(d.from)} – ${formatTime(d.to)}` : "Closed");
  return [
    ["Monday – Friday", fmt(h.weekdays)],
    ["Saturday", fmt(h.saturday)],
    ["Sunday", fmt(h.sunday)],
  ];
}

/** A long "about" (over 160 characters) is set at reading size, not as a big statement. */
export const longText = (t: string | undefined) => (t?.trim().length ?? 0) > 160;

/** "01", "02"… */
export const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The name in big type, sized so it never runs past about two lines: `fill` is the share of the
 * width it may take, `max` the largest size in px, `em` the width of a letter in ems.
 */
export function nameSize(name: string, { fill = 86, max = 200, em = 0.5, vw = 16 } = {}): string {
  const words = name.trim().split(/\s+/);
  const chars = name.length <= 12 ? name.length : Math.max(...words.map((w) => w.length), Math.ceil(name.length / 2), 6);
  return `min(${Math.min(vw, fill / (chars * em)).toFixed(2)}vw, ${max}px)`;
}

/** Text as rising words: each word clipped and sliding up in turn (CSS: .st-w / .st-wi). */
export function Words({ text, start = 0 }: { text: string; start?: number }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="st-w">
            <span className="st-wi" style={{ "--i": Math.min(start + i, 18) } as React.CSSProperties}>
              {w}
            </span>
          </span>{" "}
        </Fragment>
      ))}
    </>
  );
}

/**
 * A photo: the phone copy or the full photo, its blurred copy while it loads, its focal point. `eager`
 * for the first screen only.
 */
export function Pic({ url, sizes, focal, tone, eager = false, className, alt = "", par }: { url: string; sizes: string; focal?: { x: number; y: number } | string; tone?: string; eager?: boolean; className?: string; alt?: string; /** Parallax strength (StyleMotion), e.g. 0.1. */ par?: number }) {
  const pos = typeof focal === "string" ? focal : focal ? focalPosition(focal) : undefined;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      srcSet={photoSrcSet(url)}
      sizes={sizes}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      decoding="async"
      className={className}
      data-par={par}
      {...blurProps(url, { tone, style: pos ? { objectPosition: pos } : undefined })}
    />
  );
}

/**
 * A portfolio tile that opens the full-screen viewer (StyleViewer). Videos show their frame with a
 * play mark and play only in the viewer.
 */
export function ViewTile({ p, set, sizes, className, children, label, keepShape = false }: { p: PortfolioPhoto; set: string; sizes: string; className?: string; children?: React.ReactNode; label: string; /** Keep the photo's own shape (when it's known). */ keepShape?: boolean }) {
  const video = p.kind === "video";
  return (
    <button
      type="button"
      className={className}
      style={keepShape && p.width && p.height ? { aspectRatio: `${p.width} / ${p.height}` } : undefined}
      data-view=""
      data-view-set={set}
      data-src={video ? p.url : (smallOf(p.url) ?? p.url)}
      data-full={video ? undefined : p.url}
      data-poster={video ? p.thumbUrl : undefined}
      data-kind={video ? "video" : "photo"}
      data-cap={p.caption ?? ""}
      aria-label={`Open ${video ? "video" : "photo"}${p.caption ? `: ${p.caption}` : ""} (${label})`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={p.thumbUrl}
        srcSet={video ? undefined : `${p.thumbUrl} 400w, ${smallOf(p.url) ? `${smallOf(p.url)} 700w, ` : ""}${p.url} 1400w`}
        sizes={sizes}
        alt=""
        loading="lazy"
        decoding="async"
        {...blurProps(p.thumbUrl, { tone: p.tone })}
      />
      {video && <span className="st-play" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Stars({ n }: { n: number }) {
  const r = Math.round(n);
  return (
    <span className="st-stars" role="img" aria-label={`${n} out of 5`}>
      {"★".repeat(r)}
      <span className="st-stars-off">{"★".repeat(5 - r)}</span>
    </span>
  );
}

/** The WhatsApp button beside Book, in the style's own button. */
export function WaButton({ href, cls }: { href?: string | null; cls: string }) {
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      <ActionIcon kind="whatsapp" /> WhatsApp
    </a>
  ) : null;
}

/** Call, WhatsApp and social links as a row of the style's own buttons. */
export function Contacts({ d, cls }: { d: PageData; cls: string }) {
  return (
    <>
      {d.waHref && (
        <a href={d.waHref} target="_blank" rel="noopener noreferrer" className={cls}>
          <ActionIcon kind="whatsapp" /> WhatsApp
        </a>
      )}
      {d.callHref && (
        <a href={d.callHref} className={cls}>
          <ActionIcon kind="call" /> Call
        </a>
      )}
      {d.socials.map((s) => (
        <a key={s.kind} href={s.href} target="_blank" rel="noopener noreferrer" className={cls}>
          <ActionIcon kind={s.kind} /> {s.label}
        </a>
      ))}
    </>
  );
}

/**
 * The drop band in the style's own colours: a live drop with the gold Claim button (the one Tikka
 * mark on the page, design/BRAND.md), or the next drop / Notify me.
 */
export function StyleDropBand({ b, live, next, fromCard, cls }: Pick<StylePageProps, "b" | "live" | "next" | "fromCard"> & { cls: string }) {
  if (live) return <LiveBand b={b} live={live} fromCard={fromCard} cls={cls} />;
  const page = claimMode() === "page";
  // Page-claim mode: Notify me is off, so with no drop coming there's nothing to offer.
  if (page && !next) return null;
  return (
    <div className={`st-band ${cls}-band`}>
      <p>
        {next ? (
          <>
            <b>{next.name}</b>
            <small>
              Opens {shortDate(next.startsAt)}, {clockTime(next.startsAt)}
            </small>
          </>
        ) : (
          <>
            <b>Be the first to know</b>
            <small>When {b.name} has something new</small>
          </>
        )}
      </p>
      <NotifyMe businessSlug={b.slug} businessName={b.name} dropSlug={next?.slug} opensLabel={next ? `${shortDate(next.startsAt)}, ${clockTime(next.startsAt)}` : undefined} className={`st-notify ${cls}-notify`} page={page}>
        {next ? "Notify me" : "Get notified"}
      </NotifyMe>
    </div>
  );
}

function LiveBand({ b, live, fromCard, cls }: { b: StylePageProps["b"]; live: PageDrop; fromCard?: boolean; cls: string }) {
  return (
    <div className={`st-band st-band-live ${cls}-band`}>
      <p>
        <b>{live.name}</b>
        <small>
          {count(live.left)} Tikkas left · ends {shortDate(live.endsAt)}
        </small>
      </p>
      <Link href={`/d/${b.slug}/${live.slug}${fromCard ? "?c=card" : ""}`} className="st-claim">
        Claim yours <ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}

/** Phones: Book and WhatsApp within thumb reach. */
export function StickyBar({ cls, book, bookProps, wa, label = "Book a time" }: { cls: string; book: string | null; bookProps: Record<string, string | undefined>; wa?: string; label?: string }) {
  if (!book && !wa) return null;
  return (
    <div className={`st-bar ${cls}-bar`}>
      {book && (
        <a {...bookProps} className="st-bar-main">
          {label}
        </a>
      )}
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className="st-bar-wa">
          <ActionIcon kind="whatsapp" /> WhatsApp
        </a>
      )}
    </div>
  );
}

/** "Made with Tikka" (not with Tikka Plus). */
export function MadeWith({ className }: { className: string }) {
  return (
    <a href="https://usetikka.com" className={className}>
      Made with Tikka
    </a>
  );
}
