import Link from "next/link";
import { BringFriend } from "@/components/loyalty/BringFriend";
import type { ComeBack } from "@/lib/come-back";

/**
 * The reason to come back, on a booking pass or a receipt (light pages): their next visit or "Book
 * your next visit", the next-visit reward waiting, and the loyalty card. One block, business first.
 * The used Tikka shows the same inside its night stage (ClaimFlow).
 */
export function ComeBackCard({ c }: { c: ComeBack }) {
  const book = !c.next && c.bookingsOn ? `/${c.businessSlug}${c.reward?.token && !c.reward.booked ? `?tikka=${encodeURIComponent(c.reward.token)}` : ""}` : null;
  if (!c.next && !book && !c.reward && !c.loyalty && !c.friend) return null;
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5" aria-labelledby="come-back-h">
      <h2 id="come-back-h" className="text-title">
        {c.next ? "Your next visit" : `Come back to ${c.businessName}`}
      </h2>
      {c.next && (
        <div className="grid gap-2">
          <p className="text-body">
            <b>{c.next.when}</b> · {c.next.service}
          </p>
          <Link href={`/bk/${c.next.token}`} className="biz-btn min-h-12 w-full border border-line-strong">
            See your booking
          </Link>
        </div>
      )}
      {c.reward && (
        <p className="text-body">
          Waiting for you: <b>{c.reward.title}</b>, until {c.reward.until}.{" "}
          {c.reward.token && (
            <Link href={`/t/${c.reward.token}`} className="font-semibold underline">
              Show it at the counter
            </Link>
          )}
        </p>
      )}
      {c.loyalty && (
        <p className="text-body">
          <b>Loyalty card: {c.loyalty.stamps}.</b> {c.loyalty.line}{" "}
          {c.loyalty.token && (
            <Link href={`/l/${c.loyalty.token}`} className="font-semibold underline">
              See your card
            </Link>
          )}
        </p>
      )}
      {book && (
        <Link href={book} className="biz-btn min-h-[52px] w-full" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          Book your next visit
        </Link>
      )}
      {c.friend && (
        <BringFriend
          url={c.friend.url}
          business={c.businessName}
          welcome={c.friend.welcome}
          thanks={c.friend.thanks}
          className="biz-btn flex min-h-12 w-full items-center justify-center gap-2 border border-line-strong"
          noteClassName="text-caption text-ink-muted"
        />
      )}
    </section>
  );
}
