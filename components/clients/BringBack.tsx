// "Bring them back" (docs/PLAN_DEC_2026.md, Step 9; Tikka Plus): three short lists of customers
// worth a message, each with one tap to WhatsApp from the owner's own phone. Server-rendered: no
// client JavaScript. Without Plus the page only gets the counts and shows a pitch.

import { ArrowLeft, MessageCircle, Sparkles } from "lucide-react";
import Link from "next/link";
import { BRING_BACK_LISTS, bringBackMessage, type BringBackList } from "@/lib/bring-back";
import { formatPhone, relativeDay, type Client } from "@/lib/clients";
import { waLink } from "@/lib/leads";

export type BringBackData =
  | { plus: true; lists: Record<BringBackList, Client[]> }
  | { plus: false; counts: Record<BringBackList, number> };

export function BringBackCard({ total }: { total: number }) {
  return (
    <Link href="/app/leads?view=back" className="flex items-center gap-3 rounded-card border-2 border-line bg-surface-raised px-4 py-3.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
        <MessageCircle size={20} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[17px]">Bring them back</b>
        <span className="text-caption text-ink-muted">{total > 0 ? `${total} customers worth a message` : "Who to message to fill your diary"}</span>
      </span>
    </Link>
  );
}

export function BringBack({ data, businessName, link, now }: { data: BringBackData; businessName: string; link: string; now: Date }) {
  return (
    <>
      <div>
        <Link href="/app/leads" className="text-caption inline-flex min-h-11 items-center gap-1 text-ink-muted">
          <ArrowLeft size={16} aria-hidden="true" /> Customers
        </Link>
        <h1 className="text-heading">Bring them back</h1>
        <p className="text-body mt-1 text-ink-muted">People worth a message today. Tap one and WhatsApp opens on your phone with a message ready; change it if you like.</p>
      </div>

      {!data.plus ? (
        <div className="grid gap-3 rounded-card border-2 border-gold bg-gold-soft p-4">
          <p className="text-body">
            {[
              data.counts.away ? `${data.counts.away} haven't been back in a while` : "",
              data.counts.birthday ? `${data.counts.birthday} have a birthday this month` : "",
              data.counts.never ? `${data.counts.never} claimed a Tikka but never came` : "",
            ]
              .filter(Boolean)
              .join(", ") || "As your customer list grows, Tikka shows you who to message."}
          </p>
          <p className="text-body text-ink-muted">See who they are and message them in one tap with Tikka Plus.</p>
          <Link href="/app/plus" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-pill bg-ink px-5 font-bold text-surface">
            <Sparkles size={18} aria-hidden="true" /> Get Tikka Plus
          </Link>
        </div>
      ) : (
        BRING_BACK_LISTS.map((l) => {
          const people = data.lists[l.id];
          return (
            <section key={l.id} className="grid gap-2">
              <div>
                <h2 className="text-[19px] font-bold">
                  {l.title} {people.length > 0 && <span className="text-ink-muted">· {people.length}</span>}
                </h2>
                <p className="text-caption text-ink-muted">{l.why}</p>
              </div>
              {people.length === 0 ? (
                <p className="text-body rounded-card border border-dashed border-line-strong bg-surface-raised p-4 text-ink-muted">{l.empty}</p>
              ) : (
                <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">
                  {people.slice(0, 30).map((c) => {
                    const wa = c.phone ? waLink(c.phone, bringBackMessage(l.id, c, businessName, link)) : null;
                    const detail =
                      l.id === "birthday"
                        ? `Birthday ${Number(c.note.birthday!.slice(3))} ${new Date(`2026-${c.note.birthday}T12:00:00Z`).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`
                        : l.id === "away"
                          ? `Last came ${c.lastVisit ? relativeDay(c.lastVisit, now) : ""} · ${c.visits} ${c.visits === 1 ? "visit" : "visits"}`
                          : `Claimed ${relativeDay(c.history.find((h) => h.kind === "tikka")?.at ?? now.toISOString(), now)}`;
                    return (
                      <li key={c.key} className="flex items-center gap-3 px-4 py-3">
                        <Link href={`/app/leads/${encodeURIComponent(c.key)}`} className="min-w-0 flex-1">
                          <b className="block truncate">{c.name}</b>
                          <span className="text-caption block text-ink-muted">{detail}</span>
                          {c.phone && <span className="text-caption block text-ink-muted">{formatPhone(c.phone)}</span>}
                        </Link>
                        {wa && (
                          <a href={wa} target="_blank" rel="noopener" className="inline-flex min-h-11 shrink-0 items-center rounded-pill border-2 border-ink px-4 font-bold">
                            Message
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })
      )}
    </>
  );
}
