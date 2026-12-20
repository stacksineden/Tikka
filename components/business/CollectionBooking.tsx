import { BookingFlow } from "@/components/business/BookingFlow";
import { BookingSheet } from "@/components/business/BookingSheet";
import { CalendarSheet } from "@/components/business/CalendarSheet";
import { demoDepositRule, getBookingRules, serviceLengths } from "@/lib/bookings-data";
import { isDbId } from "@/lib/data";
import { place } from "@/lib/format";
import { QuoteRequestSheet } from "@/components/business/QuoteRequestSheet";
import { areaExample } from "@/lib/nigeria";
import { bookableOnline, bookingLink, bookingNumber, priceText, quoteWhatsApp } from "@/lib/page";
import { collectionBookingLink, type ShownCollection } from "@/lib/portfolio";
import { reachLabel } from "@/lib/presets";
import { sheetTheme } from "@/lib/sheet-theme";
import type { Business, PageStyle } from "@/lib/types";

/**
 * Book on a collection's own page (/[slug]/work/[collection]) works like Book on the business page:
 * with bookings on it opens the booking sheet (choices, free times, the deposit), with this
 * collection's service picked when it can be booked online; with the owner's own booking link it goes
 * there; only a business without online bookings gets the WhatsApp message. `attrs` go on every Book
 * link (the href stays a working link before the script loads); `sheets` is the sheet itself.
 */
export async function collectionBooking(ownerId: string, b: Business, c: ShownCollection, look: PageStyle): Promise<{ href: string | null; attrs: Record<string, string>; sheets: React.ReactNode }> {
  const number = bookingNumber(b);
  // A collection whose service is priced by quote ("Bridal"): its button is Get a quote.
  if (c.service?.quote) {
    const s = c.service;
    return {
      href: quoteWhatsApp(b, s) ?? "#quote",
      attrs: { "data-quote": "", "data-quote-name": s.name },
      sheets: (
        <QuoteRequestSheet
          slug={b.slug}
          business={b.name}
          services={[{ name: s.name, people: !!s.perPerson || !!s.eventDay, description: s.description }]}
          theme={sheetTheme(look, b.page?.galleryTone, b.brandColor, b.onBrandColor)}
          whatsapp={number ? `https://wa.me/${number.slice(1)}` : null}
          placeHint={areaExample(b.city) ? `e.g. ${areaExample(b.city)}, or the venue` : "The area, or the venue"}
        />
      ),
    };
  }
  const external = b.actions.find((a) => a.kind === "book")?.value.trim() || null;
  const rules = external ? null : await getBookingRules(ownerId, b);
  const bookable = b.services.filter(bookableOnline);
  const calendar = !external && !!rules && bookable.length > 0;
  const sheet = calendar || (!external && !!number);
  const href = external ?? (calendar ? bookingLink(b) ?? "#book" : collectionBookingLink(b, c));
  const service = calendar && c.service?.id && bookable.some((s) => s.id === c.service!.id) ? c.service : undefined;
  const attrs: Record<string, string> = sheet
    ? {
        "data-book": "",
        ...(service
          ? { "data-book-id": service.id!, "data-book-name": service.name, "data-book-price": service.priceKind === "ask" || service.price === null ? "" : priceText(service) }
          : {}),
      }
    : {};

  const sheets =
    calendar && (b.trades?.length || isDbId(ownerId)) ? (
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
          deposit: demoDepositRule(ownerId, b),
          gapMinutes: b.gapMinutes,
          homeGapMinutes: b.homeGapMinutes,
          live: isDbId(ownerId),
          idChecked: b.idChecked,
        }}
        services={bookable}
        theme={sheetTheme(look, b.page?.galleryTone, b.brandColor, b.onBrandColor)}
      />
    ) : calendar ? (
      <CalendarSheet
        slug={b.slug}
        business={b.name}
        number={number}
        services={bookable.map((s) => ({
          id: s.id!,
          name: s.name,
          minutes: serviceLengths(ownerId, b)[s.id!],
          price: s.priceKind === "ask" || s.price === null ? "" : priceText(s),
          priceKobo: s.priceKind === "fixed" && s.price !== null ? Math.round(s.price * 100) : undefined,
        }))}
      />
    ) : sheet && number ? (
      <BookingSheet business={b.name} number={number} hours={b.hours} />
    ) : null;

  return { href, attrs, sheets };
}
