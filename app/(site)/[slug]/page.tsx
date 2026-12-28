import { getPagePackages, isPackageToken, packageForSheet } from "@/lib/packages-data";
import { PageViewBeacon } from "@/components/business/PageViewBeacon";
import "@/components/tikka/tikka.css";
import "@/components/business/site.css";
import type { Metadata } from "next";
import { ArrowUpRight, CalendarDays, MapPin, Star } from "lucide-react";
import { VerifiedSeal } from "@/components/business/VerifiedSeal";
import Link from "next/link";
import { NotHere } from "@/components/site/NotHere";
import { dbPageStatus } from "@/lib/business-db";
import { notFound, redirect } from "next/navigation";
import { redirectIfMoved } from "@/lib/moved";
import { Fragment, Suspense } from "react";
import { OwnWords } from "@/components/business/OwnWords";
import { BookingSheet } from "@/components/business/BookingSheet";
import { DropBand } from "@/components/business/DropBand";
import { PhotoPage } from "@/components/business/photo/PhotoPage";
import { LuxePage } from "@/components/business/styles/LuxePage";
import { SoftPage } from "@/components/business/styles/SoftPage";
import { PortfolioPage } from "@/components/business/styles/PortfolioPage";
import { FilmPage } from "@/components/business/styles/FilmPage";
import { CalendarSheet } from "@/components/business/CalendarSheet";
import { BookingFlow } from "@/components/business/BookingFlow";
import { BuyPackageSheet } from "@/components/business/BuyPackageSheet";
import { PagePackages } from "@/components/business/PagePackages";
import { QuoteRequestSheet } from "@/components/business/QuoteRequestSheet";
import { areaExample } from "@/lib/nigeria";
import { FriendWelcome } from "@/components/business/FriendWelcome";
import { sheetTheme } from "@/lib/sheet-theme";
import { reachLabel } from "@/lib/presets";
import { bizSerif } from "@/components/business/fonts";
import { Gallery } from "@/components/business/Gallery";
import { Reveal } from "@/components/business/Reveal";
import { BudgetSheet } from "@/components/business/BudgetSheet";
import { ServicesSection } from "@/components/business/ServicesSection";
import { offerPrices } from "@/lib/price-offers";
import { budgetServices, flowOffer, isOfferToken, openOffer } from "@/lib/price-offers-data";
import { Logo } from "@/components/site/Logo";
import { SeasonScene } from "@/components/business/Season";
import { ACTION_LABEL, ActionIcon, actionHref } from "@/components/tikka/ActionIcon";
import { isSocial } from "@/lib/social";
import { demoDepositRule, getBookingDeposits, getBookingRules, getTikkaForBooking, serviceLengths } from "@/lib/bookings-data";
import { paystackMode } from "@/lib/paystack";
import { getBusinessBySlug, getBusinessReviews, getPageDrops, isDbId } from "@/lib/data";
import { count, place } from "@/lib/format";
import { bookableOnline, bookingLink, bookingNumber, chatLink, focalPosition, priceText, quoteWhatsApp, heroHeadline, isPageStyle, pageStyle, serviceGroups, showsLocation, visibleSections, whereLine, withGroups } from "@/lib/page";
import { photoSrcSet } from "@/lib/media-path";
import { collectionLine, portfolioView, withServicePhotos } from "@/lib/portfolio";
import { SITE } from "@/lib/qr";
import { formatTime } from "@/lib/setup";
import type { Business, OpeningHours } from "@/lib/types";
import { LoadingGrid } from "@/components/ui/Loading";
import { blurProps } from "@/lib/blur";
import { hasPlus } from "@/lib/plus";

// The free business page: a one-page website for the business's Instagram and WhatsApp bio
// (PRD A5). One fixed editorial layout filled with their content and brand colour; empty
// sections hide. Animation is CSS plus one IntersectionObserver (components/business/Reveal).

export async function generateMetadata({ params, searchParams }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  // A style preview (?preview=luxe, from Your page) is never indexed.
  const preview = isPageStyle((await searchParams).preview);
  const found = await getBusinessBySlug(slug);
  if (!found) return { title: (await dbPageStatus(slug)) === "unavailable" ? "Page not available" : "Page not found", robots: { index: false } };
  const b = found.business;
  const title = `${b.name} · ${place(b.area, b.city)} · Tikka`;
  const description = b.page?.subline || b.about || `${b.name}: ${b.category} in ${place(b.area, b.city)}. Services, prices, photos and reviews.`;
  const image = b.page?.heroImageUrl ?? (b.logoUrl?.startsWith("/") ? b.logoUrl : undefined);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `${SITE}/${b.slug}` },
    openGraph: { title, description, url: `${SITE}/${b.slug}`, type: "website", images: image ? [image] : undefined },
    robots: preview ? { index: false, follow: false } : { index: true, follow: true },
  };
}

/** Text as rising words: each word is clipped and slides up (delays capped so long text stays quick). */
function Words({ text, start = 0 }: { text: string; start?: number }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="w">
            <span className="wi" style={{ "--i": Math.min(start + i, 24) } as React.CSSProperties}>
              {w}
            </span>
          </span>
{" "}
        </Fragment>
      ))}
    </>
  );
}

/** Big type that fills the width: sized from the longest line so the name never overflows. */
function fitSize(name: string): string {
  const words = name.trim().split(/\s+/);
  const oneLine = name.length <= 14;
  // Longer names are sized to fit in about two lines, never by their longest word alone
  // (which let a long name run to five lines of giant type).
  const chars = oneLine ? name.length : Math.max(...words.map((w) => w.length), Math.ceil(name.length / 2), 6);
  // Fraunces, normal case, light: about 0.5em per letter. The name fills about 60% of the width,
  // never more than 13vw or 160px, so the line, address and booking link above it still breathe.
  return `min(${Math.min(13, 60 / (chars * 0.5)).toFixed(2)}vw, 160px)`;
}

function hoursRows(h: OpeningHours): [string, string][] {
  const fmt = (d: OpeningHours["weekdays"]) => (d.open ? `${formatTime(d.from)} – ${formatTime(d.to)}` : "Closed");
  return [
    ["Monday – Friday", fmt(h.weekdays)],
    ["Saturday", fmt(h.saturday)],
    ["Sunday", fmt(h.sunday)],
  ];
}

/** "OUR [ SERVICES ] SERVICES": the section heading with its bracketed tag. */
/** "01 — ABOUT US": the small numbered label above a section heading. */
function Label({ n, children, center = false }: { n?: number; children: string; center?: boolean }) {
  return (
    <p data-reveal="up" className={`biz-label ${center ? "justify-center" : ""}`}>
      {n ? <span className="biz-label-n">{String(n).padStart(2, "0")}</span> : null}
      <span className="biz-label-rule" aria-hidden="true" />
      {children}
    </p>
  );
}

function Heading({ id, n, label, title, center = false }: { id: string; n?: number; label: string; title: string; center?: boolean }) {
  return (
    <div className={center ? "text-center" : ""}>
      <Label n={n} center={center}>
        {label}
      </Label>
      <h2 id={id} data-reveal="words" className="biz-display mt-5 text-[clamp(40px,7vw,96px)]">
        <Words text={title} />
      </h2>
    </div>
  );
}

/** The logo in the top bar: 56px on phones, 64px wider up (the upload is 256px, so it stays sharp). */
function Mark({ b }: { b: Business }) {
  return (
    <span
      className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-pill text-[20px] font-extrabold ring-2 ring-on-night/25 sm:size-16 sm:text-[23px]"
      style={{ background: b.brandColor, color: b.onBrandColor }}
    >
      {b.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={b.logoUrl} alt="" className="size-full object-cover" />
      ) : (
        b.initials
      )}
    </span>
  );
}

async function BusinessPage({ params, searchParams }: { params: PageProps<"/[slug]">["params"]; searchParams: PageProps<"/[slug]">["searchParams"] }) {
  const { slug } = await params;
  const sp = await searchParams;
  const found = await getBusinessBySlug(slug);
  if (!found) {
    await redirectIfMoved(slug, (to) => `/${to}`, sp);
    // A business that's switched off says so, instead of "not found" (nothing about it is shown).
    if ((await dbPageStatus(slug)) === "unavailable") return <NotHere kind="unavailable" />;
    notFound();
  }
  // Services without a group show under "Other" once any has one (withGroups()).
  const b = { ...found.business, services: withGroups(found.business.services) };
  // The same for every visitor: the public drops, never the signed-in person's own.
  const [drops, reviews, rules] = await Promise.all([getPageDrops(b.slug, found.ownerId), getBusinessReviews(found.ownerId), getBookingRules(found.ownerId, b)]);
  const live = drops.find((d) => d.status === "live");
  // A business card scan (/c/[code] → ?c=card): the drop band passes it on to the claim page.
  const fromCard = sp.c === "card";
  // The page's style (lib/page.ts pageStyle()), or one the owner is trying on before applying it
  // (?preview=<style>, from Your page; nothing is saved).
  const look = isPageStyle(sp.preview) ? sp.preview : pageStyle(b);
  const next = drops.find((d) => d.status === "scheduled");
  const sections = new Set(visibleSections(b, { reviews: reviews.length }));
  const page = b.page ?? {};
  const work = portfolioView(b);
  // Every Book opens the booking sheet (PRD A5), unless the owner set their own booking link on
  // the Book action: then every Book goes there. The sheet's links keep the plain WhatsApp
  // message as their href, so Book works before the script loads.
  const external = b.actions.find((a) => a.kind === "book")?.value.trim() || null;
  const number = bookingNumber(b);
  // With bookings set up (docs/BOOKINGS.md), Book opens the calendar: only free times, and picking
  // one books it. Otherwise the WhatsApp request sheet, as before.
  // Only priced services are booked online; "Ask for price" ones ask on WhatsApp (needsPrice()), and
  // quote services open Get a quote (bookableOnline()).
  const bookable = b.services.filter(bookableOnline);
  const quoteServices = b.services.filter((s) => s.quote);
  const calendar = !external && !!rules && bookable.length > 0;
  const sheet = calendar || (!external && !!number);
  const book = external ?? bookingLink(b) ?? (calendar ? "#book" : null);
  // "Book a time to use it" from a Tikka's card: ?tikka=<card link>. Only this business's, unused Tikkas.
  const tikkaToken = typeof sp.tikka === "string" ? sp.tikka : null;
  const tikka = calendar && tikkaToken ? await getTikkaForBooking(tikkaToken, found.ownerId, b) : null;
  // "Book a visit" from a customer's package link: ?package=<its link>. Only this business's, with a visit free.
  const pack = calendar && !tikka && isPackageToken(sp.package) ? await packageForSheet(sp.package, found.ownerId, b) : null;
  // A price the owner agreed with this client: ?offer=<its link>. Already booked with it: her booking opens.
  const offerToken = calendar && !tikka && !pack && isOfferToken(sp.offer) ? sp.offer : null;
  const opened = offerToken ? await openOffer(offerToken, found.ownerId, b).catch(() => null) : null;
  if (opened?.booking) redirect(`/bk/${opened.booking}`);
  const offer = opened && offerToken ? flowOffer(offerToken, opened, b) : null;
  // "Working with a budget?" under the price, once the owner said yes to budgets.
  const newSheet = calendar && (!!b.trades?.length || isDbId(found.ownerId));
  const budget = newSheet && !tikka && !pack ? await budgetServices(found.ownerId, b).catch(() => []) : [];
  // Prepaid packages to buy (Tikka Plus), under the services in every style.
  const offers = await getPagePackages(found.ownerId, b).catch(() => []);
  const theme = sheetTheme(look, b.page?.galleryTone, b.brandColor, b.onBrandColor);
  const packages = offers.length ? <PagePackages offers={offers} theme={theme} /> : null;
  // Deposits (REVENUE_PLAN 5.4): shown on each service card and on the sheet before paying.
  const deposits = calendar ? await getBookingDeposits(found.ownerId, b, paystackMode()) : { counts: true, services: {} as Record<string, number> };
  // Each service's link: a quote service asks on WhatsApp until the Get a quote sheet takes over.
  const serviceLinks = b.services.map((s) => (s.quote ? (quoteWhatsApp(b, s) ?? "#quote") : (external ?? bookingLink(b, s) ?? (calendar ? "#book" : null))));
  const bookProps = { href: book ?? undefined, target: "_blank", rel: "noopener noreferrer", ...(sheet ? { "data-book": "" } : {}) };
  const wa = chatLink(b);
  const call = b.actions.find((a) => a.kind === "call");
  const socials = b.actions.filter((a) => isSocial(a.kind));
  const loc = place(b.area, b.city);
  const mapsQuery = b.address || `${b.name}, ${loc}`;
  const statement = heroHeadline(b);
  const intro = page.subline?.trim() || `Welcome to ${b.name}.`;
  const nav = [
    sections.has("about") && ["About", "#about"],
    sections.has("services") && ["Services", "#services"],
    sections.has("portfolio") && ["Work", "#work"],
    sections.has("location") && ["Visit", "#visit"],
  ].filter(Boolean) as [string, string][];
  const style = { "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties;
  // Section labels are numbered in page order, counting only the sections this page shows.
  const numbered = (["about", "services", "portfolio", "reviews", "team", "faqs", "location"] as const).filter((k) => sections.has(k));
  const n = (k: (typeof numbered)[number]) => numbered.indexOf(k) + 1;

  const sheets = (
    <>
      {/* Counts the visit for the owner's Your page (a style preview isn't a visit). */}
      {!isPageStyle(sp.preview) && <PageViewBeacon slug={b.slug} />}
      {quoteServices.length > 0 && (
        <QuoteRequestSheet
          slug={b.slug}
          business={b.name}
          services={quoteServices.map((s) => ({ name: s.name, people: !!s.perPerson || !!s.eventDay, description: s.description }))}
          theme={theme}
          whatsapp={number ? `https://wa.me/${number.slice(1)}` : null}
          placeHint={areaExample(b.city) ? `e.g. ${areaExample(b.city)}, or the venue` : "The area, or the venue"}
        />
      )}
      {offers.length > 0 && <BuyPackageSheet slug={b.slug} business={b.name} offers={offers} theme={theme} whatsapp={number ? `https://wa.me/${number.slice(1)}` : null} />}
      {(budget.length > 0 || (offerToken && !offer)) && (
        <BudgetSheet
          slug={b.slug}
          business={b.name}
          services={b.services
            .filter((s) => budget.includes(s.name))
            .map((s) => ({ id: s.id!, name: s.name, prices: offerPrices(s).map((o) => ({ ...o, at: s.options?.length ? s.options.findIndex((x) => x.label === (o.option ?? s.options![0].label)) : undefined })) }))}
          theme={theme}
          whatsapp={number ? `https://wa.me/${number.slice(1)}` : null}
          ended={!!offerToken && !offer}
        />
      )}
      {/* Bring a friend: who sent them and what they get. */}
      <FriendWelcome slug={b.slug} business={b.name} />
      {calendar && (b.trades?.length || isDbId(found.ownerId)) ? (
        // The booking sheet with choices, extras, home service, event days and the deposit. Every real
        // business (docs/DB_MOVE.md: everyone gets the new experience) and the new-setup demo ones.
        <BookingFlow
          business={{
            slug: b.slug,
            name: b.name,
            workPlace: b.workPlace ?? "shop",
            travelFee: b.travelFee ?? 0,
            reach: b.travelReach ? reachLabel(b.travelReach, b) : `Anywhere in ${b.city}`,
            city: b.city,
            state: b.state,
            travelZones: b.travelZones,
            travelReach: b.travelReach,
            address: b.address || place(b.area, b.city),
            rules: b.bookingRules ?? [],
            deposit: demoDepositRule(found.ownerId, b),
            gapMinutes: b.gapMinutes,
            homeGapMinutes: b.homeGapMinutes,
            live: isDbId(found.ownerId),
            idChecked: b.idChecked,
          }}
          services={bookable}
          quotes={quoteServices}
          theme={theme}
          tikka={tikka ?? undefined}
          pack={pack ?? undefined}
          offer={offer ?? undefined}
          budget={budget}
        />
      ) : calendar ? (
        <CalendarSheet
          slug={b.slug}
          business={b.name}
          number={number}
          services={bookable.map((s) => ({ id: s.id!, name: s.name, minutes: serviceLengths(found.ownerId, b)[s.id!], price: s.priceKind === "ask" || s.price === null ? "" : priceText(s), priceKobo: s.priceKind === "fixed" && s.price !== null ? Math.round(s.price * 100) : undefined }))}
          tikka={tikka ? { token: tikka.token, name: tikka.name, until: tikka.until, reward: tikka.reward, booking: tikka.booking } : undefined}
        />
      ) : (
        sheet && <BookingSheet business={b.name} number={number!} hours={b.hours} />
      )}
    </>
  );

  const styleProps = {
    packages,
    budget,
    fromCard,
    b,
    live,
    next,
    reviews,
    sections,
    book,
    bookProps,
    sheet,
    serviceLinks,
    deposits: deposits.services,
    preview: isPageStyle(sp.preview) ? sp.preview : undefined,
  };
  const Other = look === "luxe" ? LuxePage : look === "soft" ? SoftPage : look === "portfolio" ? PortfolioPage : look === "film" ? FilmPage : null;
  if (Other) {
    return (
      <div className={bizSerif.variable}>
        <Other {...styleProps} />
        {sheets}
      </div>
    );
  }
  if (look === "photography") {
    return (
      <div className={bizSerif.variable}>
        <PhotoPage
          packages={packages}
          budget={budget}
          fromCard={fromCard}
          b={b}
          live={live}
          next={next}
          reviews={reviews}
          sections={sections}
          book={book}
          bookProps={bookProps}
          sheet={sheet}
          serviceLinks={serviceLinks}
          deposits={deposits.services}
          preview={isPageStyle(sp.preview) ? sp.preview : undefined}
        />
        {sheets}
      </div>
    );
  }

  return (
    <div id="biz" data-theme="light" className={`biz ${bizSerif.variable}`} style={style}>
      <Reveal rootId="biz" />

      {/* 1. Hero: full-bleed photo, slim nav, a line and a link bottom-left, the name in giant type. */}
      {/* The backdrop: a soft, blurred copy of the same photo (same file, no extra download), with
          the sharp hero inset on top of it like a card. */}
      <header className="biz-backdrop relative isolate p-2.5 sm:p-5 lg:p-8" style={{ background: b.brandColor }}>
        {page.heroImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.heroImageUrl} alt="" aria-hidden="true" className="biz-backdrop-img absolute inset-0 -z-10 size-full object-cover" />
        )}
        <div className="biz-hero-frame relative isolate flex min-h-[72svh] flex-col overflow-hidden text-on-night sm:min-h-[calc(100svh-40px)] lg:min-h-[calc(100svh-64px)]" style={{ background: b.brandColor }}>
        {page.heroImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.heroImageUrl} alt="" fetchPriority="high" className="biz-hero-img absolute inset-0 -z-10 size-full object-cover" {...blurProps(page.heroImageUrl, { style: { objectPosition: focalPosition(page.heroFocal) } })} />
        ) : (
          <div className="absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute -right-32 -top-32 size-[520px] rounded-pill bg-on-night/10" />
            <div className="absolute -bottom-40 -left-24 size-96 rounded-pill bg-night/15" />
          </div>
        )}
        {/* The scrim: darker at the top for the nav and much darker at the bottom, plus a soft
            shade behind the intro, so the words read on any photo. */}
        <div className="biz-hero-scrim absolute inset-0 -z-10" aria-hidden="true" />
        <SeasonScene look="beauty" />

        <nav className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 pt-4 sm:px-8 sm:pt-6" aria-label={b.name}>
          <span className="flex min-w-0 items-center gap-3">
            <Mark b={b} />
            <span className="truncate font-display text-[17px] font-extrabold uppercase tracking-[-0.02em]">{b.name}</span>
          </span>
          {nav.length > 0 && (
            <ul className="hidden items-center gap-7 md:flex">
              {nav.map(([l, h]) => (
                <li key={h}>
                  <a href={h} className="biz-hero-text text-[12px] font-semibold uppercase tracking-[0.1em] text-on-night/90 hover:text-on-night">
                    {l}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {book && (
            <a {...bookProps} className="biz-btn min-h-10 bg-ink px-4 text-[13px] text-surface-raised">
              <span className="sm:hidden">Book</span>
              <span className="hidden sm:inline">Book an appointment</span>
            </a>
          )}
        </nav>

        <div className="biz-hero-words mt-auto w-full px-4 pb-6 sm:px-8 sm:pb-8">
          <div className="biz-fade-in biz-hero-text mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div className="max-w-md">
              {/* Four levels: trust chips, the intro (the loudest), where, then the action. */}
              {((b.verified || b.idChecked) || b.rating) && (
                <div className="mb-4 flex flex-wrap items-center gap-2 text-on-night">
                  {(b.verified || b.idChecked) && (
                    <VerifiedSeal id="biz-verified" name={b.name} idChecked={b.idChecked} className="vs-glass" />
                  )}
                  {b.rating ? (
                    <span className="biz-chip-glass">
                      <Star size={13} className="fill-current text-gold" aria-hidden="true" /> {b.rating} · {count(b.reviewCount)} {b.reviewCount === 1 ? "review" : "reviews"}
                    </span>
                  ) : null}
                </div>
              )}
              <p className="text-[19px] font-semibold leading-[1.4] tracking-[-0.01em] text-on-night sm:text-[22px]">{intro}</p>
              <p className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-on-night/75">
                <MapPin size={14} aria-hidden="true" />
                {whereLine(b)}
              </p>
              {(book || wa) && (
                <div className="mt-2 mb-3 flex flex-wrap items-center gap-x-6 gap-y-3">
                  {book && (
                    <a {...bookProps} className="biz-link gap-1.5 text-[17px]">
                      Book an appointment <ArrowUpRight size={18} aria-hidden="true" />
                    </a>
                  )}
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="biz-btn border border-on-night/60 text-on-night">
                      <ActionIcon kind="whatsapp" /> WhatsApp
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
          <h1 className="biz-hero-title biz-display mx-auto mt-2 max-w-7xl" style={{ fontSize: fitSize(b.name) }}>
            <Words text={b.name} />
          </h1>
        </div>
        </div>
      </header>

      {/* 2. The live drop band */}
      <DropBand b={b} live={live} next={next} fromCard={fromCard} />

      {/* 3. About: its label, a big statement, then the story. */}
      {sections.has("about") && (
        <section id="about" aria-labelledby="about-h" className="scroll-mt-4 px-4 py-24 sm:px-8 sm:py-36">
          <div className="mx-auto grid max-w-6xl justify-items-center gap-10 text-center">
            <div>
              <Label n={n("about")} center>
                About us
              </Label>
              <h2 id="about-h" data-reveal="words" className="biz-display mt-5 text-[clamp(32px,5.6vw,76px)]">
                <Words text={statement} />
              </h2>
            </div>
            <div data-reveal="up" className="max-w-xl">
              <p className="text-body-lg whitespace-pre-line text-ink-muted">{b.about}</p>
              {sections.has("services") && (
                <a href="#services" className="biz-link mt-4">
                  See our services
                </a>
              )}
            </div>
            {page.aboutImageUrl && (
              // The photo keeps its own shape, never cropped: a wide one spans the column, a tall
              // one stands at most most of a screen high, centred.
              <div data-reveal="img" className="w-fit max-w-full lg:max-w-5xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={page.aboutImageUrl}
                  srcSet={photoSrcSet(page.aboutImageUrl)}
                  sizes="(min-width: 1024px) 1024px, 100vw"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  {...blurProps(page.aboutImageUrl)}
                  className="block h-auto max-h-[min(80svh,860px)] w-auto max-w-full"
                />
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. Services */}
      {sections.has("services") && (
        <section id="services" aria-labelledby="services-h" className="scroll-mt-4 border-t border-[var(--biz-rule)] px-4 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-7xl">
            <Heading id="services-h" n={n("services")} label="What we offer" title="Our services" center />
            <div className="mt-12">
              <ServicesSection
                budget={budget}
                services={withServicePhotos(b.services, work.collections)}
                groups={serviceGroups(b.services)}
                links={serviceLinks}
                sheet={sheet}
                deposits={deposits.services}
                brand={{ color: b.brandColor, on: b.onBrandColor, initials: b.initials }}
              />
              {packages}
            </div>
          </div>
        </section>
      )}

      {/* 5. Portfolio */}
      {sections.has("portfolio") && (
        <section id="work" aria-labelledby="work-h" className="scroll-mt-4 bg-surface px-4 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-7xl">
            <Heading id="work-h" n={n("portfolio")} label="Portfolio" title="Our work" />
            {/* Collections first: a cover each, opening that collection's own page. */}
            {work.collections.length > 0 && (
              <ul data-reveal="up" className={`biz-covers mt-12 ${work.collections.length % 2 ? "biz-covers-odd" : ""}`}>
                {work.collections.map((c) => (
                  <li key={c.id}>
                    <Link href={`/${b.slug}/work/${c.slug}${isPageStyle(sp.preview) ? `?preview=${sp.preview}` : ""}`} className="biz-cover group">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={c.cover.thumbUrl}
                        srcSet={c.cover.kind === "video" ? undefined : photoSrcSet(c.cover.url)}
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                        alt=""
                        loading="lazy"
                        decoding="async"
                        {...blurProps(c.cover.thumbUrl, { tone: c.cover.tone })}
                        className="size-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                      />
                      <span className="biz-cover-cap">
                        <span className="biz-serif block text-[22px] leading-tight sm:text-[26px]">{c.name}</span>
                        <span className="mt-1 block text-[12px] opacity-85">{collectionLine(c)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {work.rest.length > 0 && (
              <div data-reveal="up" className="mt-12">
                {work.collections.length > 0 && (
                  <h3 className="biz-label mb-6">
                    <span className="biz-label-rule" aria-hidden="true" />
                    More work
                  </h3>
                )}
                <Gallery photos={work.rest} businessName={b.name} editorial />
              </div>
            )}
          </div>
        </section>
      )}

      {/* 6. Reviews (people who redeemed only) */}
      {sections.has("reviews") && (
        <section id="reviews" aria-labelledby="reviews-h" className="scroll-mt-4 px-4 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-7xl">
            <Heading id="reviews-h" n={n("reviews")} label="Reviews" title="Kind words" />
            {b.rating ? (
              <p className="text-body mt-6 flex items-center gap-1.5 text-ink-muted">
                <Star size={16} className="fill-current text-gold" aria-hidden="true" />
                {b.rating} from {count(b.reviewCount)} {b.reviewCount === 1 ? "review" : "reviews"} · every review is from a real visit
              </p>
            ) : null}
            <ul className={`-mx-4 mt-10 flex snap-x snap-mandatory scroll-px-4 gap-px overflow-x-auto px-4 py-px [scrollbar-width:none] sm:mx-0 sm:grid sm:overflow-visible sm:px-0 ${reviews.length > 1 ? "sm:grid-cols-2" : ""} ${reviews.length > 2 ? "lg:grid-cols-3" : ""}`}>
              {reviews.slice(0, 6).map((r, i) => (
                <li key={r.id} data-reveal="up" style={{ "--i": i % 3 } as React.CSSProperties} className={`flex ${reviews.length > 1 ? "w-[82%]" : "w-full"} shrink-0 snap-start flex-col p-6 shadow-[0_0_0_1px_var(--biz-rule)] sm:w-auto sm:p-8`}>
                  <p className="flex gap-0.5" aria-label={`${r.rating} out of 5`}>
                    {Array.from({ length: 5 }, (_, k) => (
                      <Star key={k} size={15} className={k < r.rating ? "fill-current text-gold" : "text-line-strong"} aria-hidden="true" />
                    ))}
                  </p>
                  <p className={`biz-serif mt-5 text-[clamp(21px,2vw,26px)] leading-snug tracking-[-0.01em] ${r.text ? "" : "text-ink-muted"}`}>{r.text ? <>&ldquo;{r.text}&rdquo;</> : `${r.rating} out of 5`}</p>
                  <p className="mt-auto pt-6 text-[12px] font-semibold uppercase tracking-[0.1em] text-ink-muted">{r.name}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 7. Team (optional) */}
      {sections.has("team") && (
        <section id="team" aria-labelledby="team-h" className="scroll-mt-4 border-t border-[var(--biz-rule)] px-4 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-7xl">
            <Heading id="team-h" n={n("team")} label="The team" title="Meet the people" />
            <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
              {page.team!.map((t, i) => (
                <li key={t.id} data-reveal="up" style={{ "--i": i % 4 } as React.CSSProperties}>
                  <div data-reveal="img" className="grid aspect-[3/4] place-items-center text-[56px] font-extrabold" style={{ background: b.brandColor, color: b.onBrandColor }}>
                    {t.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={t.photoUrl} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      t.name.trim().charAt(0)
                    )}
                  </div>
                  <p className="biz-serif mt-4 text-[22px] leading-tight">{t.name}</p>
                  {t.role && <p className="text-body text-ink-muted">{t.role}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 8. The owner's own section (optional): their rules as numbered points, or a statement. */}
      {sections.has("text") && (
        <section id="more" aria-labelledby="more-h" className="scroll-mt-4 bg-surface px-4 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-7xl">
            <OwnWords
              reveal={{ "data-reveal": "up" }}
              body={page.textBody!}
              head={
                <>
                  <Label>A note from us</Label>
                  <h2 id="more-h" data-reveal="words" className="biz-display">
                    <Words text={page.textTitle!} />
                  </h2>
                </>
              }
            />
          </div>
        </section>
      )}

      {/* 9. FAQs (optional) */}
      {sections.has("faqs") && (
        <section id="faqs" aria-labelledby="faqs-h" className="scroll-mt-4 px-4 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1fr_1.4fr]">
            <Heading id="faqs-h" n={n("faqs")} label="FAQs" title="Good questions" />
            <div className="border-t border-[var(--biz-rule)]">
              {page.faqs!.map((f) => (
                <details key={f.id} className="group border-b border-[var(--biz-rule)]">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-5 biz-serif text-[21px] leading-tight [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden="true" className="text-[26px] font-light transition-transform duration-300 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="text-body-lg -mt-1 max-w-2xl pb-6 text-ink-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 10. Hours and location (businesses people visit only) */}
      {sections.has("location") && (
        <section id="visit" aria-labelledby="visit-h" className="scroll-mt-4 border-t border-[var(--biz-rule)] px-4 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-2">
            <div>
              <Heading id="visit-h" n={n("location")} label="Visit us" title="Come say hi" />
              <p data-reveal="up" className="text-body-lg mt-8">
                {b.address && <span className="block">{b.address}</span>}
                <span className="block text-ink-muted">{loc}</span>
              </p>
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`} target="_blank" rel="noopener noreferrer" className="biz-link mt-2 gap-1">
                Directions <ArrowUpRight size={18} aria-hidden="true" />
              </a>
            </div>
            {b.hours && (
              <dl data-reveal="up" className="self-end border-t border-[var(--biz-rule)]">
                {hoursRows(b.hours).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-[var(--biz-rule)] py-5">
                    <dt className="text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-muted">{k}</dt>
                    <dd className="text-body-lg font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>
      )}

      {/* 11. Final call to action */}
      <section className="px-4 py-24 sm:px-8 sm:py-32" style={{ background: b.brandColor, color: b.onBrandColor }} aria-labelledby="cta-h">
        <div className="mx-auto max-w-7xl">
          <h2 id="cta-h" data-reveal="words" className="biz-display text-[clamp(48px,9vw,140px)]">
            <Words text="Book your visit" />
          </h2>
          <div data-reveal="up" className="mt-10 flex flex-wrap items-center gap-3">
            {book && (
              <a {...bookProps} className="biz-btn bg-surface-raised text-ink">
                <CalendarDays size={18} aria-hidden="true" />
                {sheet ? "Book a time" : "Book an appointment"}
              </a>
            )}
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="biz-btn border" style={{ borderColor: b.onBrandColor }}>
                <ActionIcon kind="whatsapp" /> WhatsApp
              </a>
            )}
            {call && (
              <a href={actionHref("call", call.value)} className="biz-btn border" style={{ borderColor: b.onBrandColor }}>
                <ActionIcon kind="call" />
                Call
              </a>
            )}
            {socials.map((a) => (
              <a key={a.kind} href={actionHref(a.kind, a.value)} target="_blank" rel="noopener noreferrer" className="biz-btn border" style={{ borderColor: b.onBrandColor }}>
                <ActionIcon kind={a.kind} />
                {ACTION_LABEL[a.kind]}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* 12. Footer: made with Tikka (no marketplace link) */}
      <footer className="px-4 pb-28 pt-8 sm:px-8 sm:pb-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <p className="text-caption text-ink-muted">
            © {b.name} · {showsLocation(b) ? loc : whereLine(b)}
          </p>
          {!hasPlus(b) && (
            <Link href="/" className="text-caption flex items-center gap-2 text-ink-muted hover:text-ink">
              Made with
              <Logo height={18} festive={false} />
              <span>· Get a free page for your business</span>
            </Link>
          )}
        </div>
      </footer>

      {/* Phones: booking stays one tap away. */}
      {book && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 bg-surface-raised/95 px-4 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 backdrop-blur sm:hidden">
          <a {...bookProps} className="biz-btn flex-1 bg-ink text-surface-raised">
            <CalendarDays size={18} aria-hidden="true" />
            {sheet ? "Book a time" : "Book an appointment"}
          </a>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="biz-btn border border-ink px-4 text-ink">
              <ActionIcon kind="whatsapp" /> WhatsApp
            </a>
          )}
        </div>
      )}

      {sheets}
    </div>
  );
}

export default function Page(props: PageProps<"/[slug]">) {
  return (
    <main className="min-h-dvh bg-surface-raised">
      <Suspense fallback={<LoadingGrid className="mx-auto max-w-5xl px-4 py-8" />}>
        <BusinessPage params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
