"use client";

// NEW DIRECTION: one customer's page in the client book. Their visits, what they've spent and owe,
// notes and birthday, and the quick things an owner does next. Owners only.

import { ArrowLeft, Banknote, CalendarPlus, Cake, Check, History, Loader2, MessageCircle, Pencil, Plus, Send, UserCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { forgiveNoShowsAction, matchWalkInAction, saveClientNameAction, saveClientNoteAction } from "@/app/app/client-actions";
import { PayLinkSheet } from "@/components/payments/PayLinkSheet";
import { ReceiptButton } from "@/components/payments/ReceiptButton";
import { AddSheet, owedSaleItem, TakeSheet, type DayItem } from "@/components/today/DayRow";
import { formatPhone, joinLabel, payLinkReasons, phoneKey, relativeDay, tikkaUseBy, type Client } from "@/lib/clients";
import { PHONE_HINT } from "@/lib/phone";
import { AlreadyPaidSheet } from "@/components/clients/AlreadyPaidSheet";
import { watParts } from "@/lib/bookings";
import { PastVisitSheet, type LoyaltyRule } from "./PastVisitSheet";
import { METHOD_LABEL, reminderText, waLink } from "@/lib/ledger";
import { ActionButton, Dot, initials, Tag } from "./ClientList";
import { clientStage, STAGES, stageAction, stageWhy } from "@/lib/client-stages";
import type { NoShowStatus } from "@/lib/no-show";

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const STATUS: Record<Client["history"][number]["status"], [string, "ok" | "bad" | "gold" | "plain" | "info"]> = {
  came: ["Came", "ok"],
  paid: ["Paid", "ok"],
  used: ["Used", "ok"],
  booked: ["Booked", "info"],
  claimed: ["Claimed", "plain"],
  no_show: ["Didn't come", "bad"],
  cancelled: ["Cancelled", "plain"],
};

export function ClientDetail({
  client: c,
  matches,
  businessName,
  link,
  now,
  payMaxKobo,
  services = [],
  noShow,
  loyalty,
  justAdded,
  serviceNames,
  birthday,
}: {
  /** Their birthday and the reward saved for it. */
  birthday?: React.ReactNode;
  /** Every service's name, for "Add a past visit". */
  serviceNames?: string[];
  /** The loyalty card's counting rules (when the business has one): "Add a past visit" says if it adds a stamp. */
  loyalty?: LoyaltyRule;
  /** Just made with "Add a customer": point at "Add a past visit". */
  justAdded?: boolean;
  /** No-show protection: missed bookings that count, and whether they pay in full to book. */
  noShow?: NoShowStatus;
  /** The price list for "Add to bill" (billServices()). */
  services?: { label: string; naira: number }[];
  client: Client;
  matches: { key: string; name: string; phone: string; visits: number }[];
  businessName: string;
  /** The business page, for the messages that invite them to book. */
  link?: string;
  now: string;
  /** Pay links are open for this business, up to this much per payment. */
  payMaxKobo?: number;
}) {
  const router = useRouter();
  const at = new Date(now);
  const [notes, setNotes] = useState(c.note.notes ?? "");
  const [month, setMonth] = useState(c.note.birthday?.slice(0, 2) ?? "");
  const [day, setDay] = useState(c.note.birthday?.slice(3, 5) ?? "");
  const [saved, setSaved] = useState(false);
  const [matchError, setMatchError] = useState(false);
  const [pending, start] = useTransition();
  // "Add to bill" on a visit: something extra after it (two more edited photos), on the same bill.
  // Then straight to "how did they pay?" (or they'll pay later), and Take ₦X on any visit still owed.
  const [addTo, setAddTo] = useState<Client["history"][number] | null>(null);
  const [take, setTake] = useState<{ x: DayItem; later: boolean } | null>(null);
  // "They already paid" on an earlier visit never marked paid (often added without a price).
  const [paid, setPaid] = useState<Client["history"][number] | null>(null);
  const [added, setAdded] = useState("");
  const [forgiven, setForgiven] = useState(false);
  // "Add a past visit" (new), or one the owner added before (change or remove).
  const [past, setPast] = useState<{ editing?: NonNullable<Client["history"][number]["past"]> & { title: string } } | null>(null);
  const payLinks = payMaxKobo !== undefined;
  const owedFor = (h: Client["history"][number], extraKobo = 0, extra = ""): DayItem | null =>
    h.saleId && h.sale
      ? owedSaleItem({ saleId: h.saleId, name: c.name, phone: c.phone, what: [h.sale.item || h.title, extra].filter(Boolean).join(" + "), totalKobo: h.sale.totalKobo + extraKobo, paidKobo: h.sale.paidKobo, leftKobo: h.owedKobo + extraKobo })
      : null;
  const first = c.name.split(" ")[0];
  const stage = clientStage(c, at);
  const stageInfo = STAGES.find((s) => s.id === stage)!;
  const next = stageAction(c, stage, { business: businessName, link }, at);
  const message = waLink(c.phone, `Hi ${first}, `);
  const remind = c.owedKobo > 0 ? waLink(c.phone, reminderText("balance", { first, business: businessName, dueKobo: c.owedKobo })) : null;

  function save() {
    start(async () => {
      await saveClientNoteAction(c.key, { notes, birthday: month && day ? `${month}-${day.padStart(2, "0")}` : undefined });
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-5">
      <Link href="/app/leads" className="text-label inline-flex min-h-11 items-center gap-1.5 justify-self-start text-ink-muted">
        <ArrowLeft size={18} aria-hidden="true" /> Customers
      </Link>

      <div className="flex items-center gap-3.5">
        <span className="grid size-16 shrink-0 place-items-center rounded-pill bg-brand-soft text-xl font-extrabold text-brand" aria-hidden="true">
          {initials(c.name)}
        </span>
        <div className="min-w-0 flex-1">
          {/* Wraps, so a long name shows in full and never widens the page. */}
          <h1 className="text-heading break-words">{c.name}</h1>
          <p className="text-body text-ink-muted">{c.phone ? formatPhone(c.phone) : "No number saved"}</p>
          {c.phone && <ChangeName phone={c.phone} name={c.name} />}
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Tag tone={c.joined === "added" ? "info" : "plain"}>{joinLabel(c.joined)}</Tag>
            {c.visits >= 5 && <Tag tone="ok">Regular</Tag>}
            {noShow?.paysInFull ? (
              <Tag tone="gold">Pays in full to book</Tag>
            ) : (
              c.noShows > 0 && <Tag tone="gold">Didn&apos;t come {c.noShows}×</Tag>
            )}
            {c.owedKobo > 0 && <Tag tone="bad">Owes {naira(c.owedKobo)}</Tag>}
          </div>
        </div>
      </div>

      {justAdded && c.phone && c.visits === 0 && (
        <section className="grid gap-2.5 rounded-card border border-line bg-success-soft p-4">
          <h2 className="text-title">{first} is saved</h2>
          <p className="text-body">Did they come to you before Tikka? Add their past visits so they count, on their loyalty card too.</p>
          <button type="button" className="btn btn-lg justify-self-start rounded-pill" onClick={() => (setAdded(""), setPast({}))}>
            <History aria-hidden="true" /> Add a past visit
          </button>
        </section>
      )}

      {/* Their stage on Customers, and the one next thing to do (the same as on their row). */}
      <section className="grid gap-2 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="stage-h">
        <p id="stage-h" className="text-caption flex items-center gap-2 font-semibold tracking-wide text-ink-muted uppercase">
          <Dot id={stage} /> {stageInfo.title}
        </p>
        <p className={`text-body font-semibold ${stage === "owes" ? "text-danger" : ""}`}>{stageWhy(c, stage, at)}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-caption min-w-0 flex-1 text-ink-muted">{stageInfo.todo}</p>
          {next && <ActionButton action={next} phone={c.phone} />}
        </div>
      </section>

      {c.openTikka && <OpenTikkaCard t={c.openTikka} at={at} />}

      {birthday}

      {noShow?.paysInFull && c.phone && (
        <section className="grid gap-2.5 rounded-card border border-line bg-gold-soft p-4">
          <h2 className="text-title">Pays in full to book</h2>
          <p className="text-body">
            {first} missed {noShow.count === 1 ? "a booking" : `${noShow.count} bookings`} with you in the last year, so they pay the full price online to book again.
          </p>
          <button
            type="button"
            disabled={pending}
            className="btn btn-secondary btn-lg justify-self-start rounded-pill"
            onClick={() =>
              start(async () => {
                const r = await forgiveNoShowsAction(c.phone!);
                if (r.ok) {
                  setForgiven(true);
                  router.refresh();
                }
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <UserCheck aria-hidden="true" />} Forgive missed bookings
          </button>
        </section>
      )}
      {forgiven && !noShow?.paysInFull && (
        <p role="status" className="text-body rounded-md bg-success-soft px-4 py-3">
          Forgiven. {first} pays the usual deposit again.
        </p>
      )}

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Visits" value={String(c.visits)} />
        <Stat label="Spent" value={naira(c.spentKobo)} />
        <Stat label={c.next ? "Next" : "Last came"} value={c.next ? relativeDay(c.next.at, at) : c.lastVisit ? relativeDay(c.lastVisit, at) : "Not yet"} small />
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
        {message && (
          <a href={message} target="_blank" rel="noreferrer" className="btn btn-lg rounded-pill">
            <MessageCircle aria-hidden="true" /> Message
          </a>
        )}
        <Link href={`/app/bookings?for=${encodeURIComponent(c.key)}`} className="btn btn-secondary btn-lg rounded-pill">
          <CalendarPlus aria-hidden="true" /> Book them in
        </Link>
        {remind && (
          <a href={remind} target="_blank" rel="noreferrer" className="btn btn-secondary btn-lg col-span-2 rounded-pill">
            <Send aria-hidden="true" /> Remind about {naira(c.owedKobo)}
          </a>
        )}
        {payMaxKobo && c.phone ? (
          <PayLinkSheet businessName={businessName} maxKobo={payMaxKobo} customer={{ name: c.name, phone: c.phone }} reasons={payLinkReasons(c)} className="btn btn-secondary btn-lg col-span-2 rounded-pill" />
        ) : null}
      </div>

      {!c.phone && <AddNumber c={c} />}

      {matches.length > 0 && (
        <section className="grid gap-2.5 rounded-card border border-line bg-gold-soft p-4">
          <h2 className="text-title">Is this the same person?</h2>
          <p className="text-body">{c.name} was saved without a number. If they&apos;re one of these customers, their visits join up.</p>
          {matches.map((m) => (
            <button
              key={m.key}
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await matchWalkInAction(c.key, c.name, m.phone);
                  if (r.ok) router.replace(`/app/leads/${encodeURIComponent(r.key)}`);
                  else setMatchError(true);
                })
              }
              className="flex min-h-14 items-center gap-3 rounded-md border border-line bg-surface-raised px-4 text-left"
            >
              <UserCheck size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <b className="block">Yes, it&apos;s {m.name}</b>
                <span className="text-caption text-ink-muted">
                  {formatPhone(m.phone)} · {m.visits} {m.visits === 1 ? "visit" : "visits"}
                </span>
              </span>
            </button>
          ))}
          {matchError && (
            <p role="alert" className="text-caption text-danger">
              That didn&apos;t work. Try again.
            </p>
          )}
        </section>
      )}

      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
        <h2 className="text-title">Notes</h2>
        <textarea aria-label={`Notes about ${first}`} className="input h-auto min-h-24 py-3 leading-6" value={notes} maxLength={500} onChange={(e) => (setNotes(e.target.value), setSaved(false))} placeholder="e.g. sensitive scalp, likes medium length, comes with her sister" />
        <div>
          <span className="text-label mb-1.5 flex items-center gap-1.5">
            <Cake size={16} aria-hidden="true" /> Birthday
          </span>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select aria-label="Birthday month" className="input" value={month} onChange={(e) => (setMonth(e.target.value), setSaved(false))}>
              <option value="">Month</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={String(i + 1).padStart(2, "0")}>
                  {m}
                </option>
              ))}
            </select>
            <select aria-label="Birthday day" className="input w-24" value={day} onChange={(e) => (setDay(e.target.value), setSaved(false))}>
              <option value="">Day</option>
              {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => (
                <option key={d} value={d}>
                  {Number(d)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button type="button" className="btn rounded-pill justify-self-start" disabled={pending} onClick={save}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} {saved ? "Saved" : "Save"}
        </button>
      </section>


      <section className="grid gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-title">Visits</h2>
          {c.phone && (
            <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-label" onClick={() => (setAdded(""), setPast({}))}>
              <History size={16} aria-hidden="true" /> Add a past visit
            </button>
          )}
        </div>
        {c.history.length === 0 && <p className="text-body rounded-card border border-dashed border-line-strong bg-surface-raised p-4 text-ink-muted">No visits yet. Add the ones from before Tikka with Add a past visit.</p>}
        {added && (
          <p role="status" className="text-body rounded-md bg-success-soft px-4 py-3">
            {added}
          </p>
        )}
        <ul className="divide-y divide-line rounded-card border border-line bg-surface-raised">
          {c.history.map((h, i) => (
            <li key={i} className="grid gap-1 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <b className="block">{h.title}</b>
                  <span className="text-caption text-ink-muted">
                    {new Date(h.at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })}
                    {h.detail ? ` · ${h.detail}` : ""}
                  </span>
                  {h.tikka && (
                    <span className="text-caption block text-ink-muted">
                      With their Tikka: {h.tikka.reward}
                      {h.tikka.used ? " · used" : " · not used yet"}
                    </span>
                  )}
                  {h.pkg && <span className="text-caption block text-ink-muted">{h.pkg === "bought" ? "Their package. Each visit shows when they use it." : "A visit from their package"}</span>}
                  {h.towards && !h.pkg && (
                    <span className="text-caption block text-ink-muted">
                      Paid towards {h.towards.title}, {new Date(h.towards.at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" })}
                    </span>
                  )}
                  {h.kind === "tikka" && h.status === "claimed" && h.expiresAt && (
                    <span className="text-caption block text-ink-muted">
                      {tikkaUseBy(h.expiresAt, at).text}
                      {h.extended ? " · given more time" : ""}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right">
                  {h.paidKobo > 0 && <b className="text-code block">{naira(h.paidKobo)}</b>}
                  {h.methods.length > 0 && <span className="text-caption text-ink-muted">{h.methods.map((m) => METHOD_LABEL[m]).join(" + ")}</span>}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {!(h.status === "paid" && h.owedKobo > 0) && <Tag tone={STATUS[h.status][1]}>{STATUS[h.status][0]}</Tag>}
                {h.owedKobo > 0 && <Tag tone="bad">Owes {naira(h.owedKobo)}</Tag>}
                {h.past && <Tag tone="info">Added by you</Tag>}
              </div>
              {h.past && (
                <div className="mt-1">
                  <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-label" onClick={() => (setAdded(""), setPast({ editing: { ...h.past!, title: h.title } }))}>
                    <Pencil size={16} aria-hidden="true" /> Change
                  </button>
                </div>
              )}
              {(canAdd(h) || (h.saleId && h.paidKobo > 0)) && (
                <div className="mt-1 flex flex-wrap gap-2">
                  {h.saleId && h.paidKobo > 0 && <ReceiptButton saleId={h.saleId} name={c.name} phone={c.phone} item={h.title} businessName={businessName} />}
                  {paidUpNoBill(h) && <ReceiptButton bookingId={h.bookingId} name={c.name} phone={c.phone} item={h.title} businessName={businessName} />}
                  {unpaidEarlier(h, at) && (
                    <button type="button" className="btn min-h-11 rounded-pill px-4 text-label" onClick={() => (setAdded(""), setPaid(h))}>
                      <Banknote size={16} aria-hidden="true" /> They already paid
                    </button>
                  )}
                  {h.owedKobo > 0 && owedFor(h) && (
                    <button type="button" className="btn min-h-11 rounded-pill px-4 text-label" onClick={() => (setAdded(""), setTake({ x: owedFor(h)!, later: false }))}>
                      <Banknote size={16} aria-hidden="true" /> Take {naira(h.owedKobo)}
                    </button>
                  )}
                  {canAdd(h) && (
                    <button
                      type="button"
                      className="btn btn-secondary min-h-11 rounded-pill px-4 text-label"
                      onClick={() => (setAdded(""), setAddTo(h))}
                    >
                      <Plus size={16} aria-hidden="true" /> Add to bill
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {past && c.phone && (
        <PastVisitSheet
          phone={c.phone}
          first={first}
          services={[...new Set(serviceNames ?? services.map((s) => s.label))]}
          loyalty={loyalty}
          editing={past.editing}
          onClose={() => setPast(null)}
          onDone={(m) => {
            setPast(null);
            setAdded(m);
          }}
        />
      )}
      {addTo && (
        <AddSheet
          x={{ name: c.name, saleId: addTo.saleId, bookingId: addTo.saleId ? undefined : addTo.bookingId, leftKobo: addTo.owedKobo, state: addTo.saleId && !addTo.owedKobo ? "done" : undefined }}
          services={services}
          onClose={() => setAddTo(null)}
          onDone={(m, kobo, what) => {
            const next = owedFor(addTo, kobo, what);
            setAddTo(null);
            router.refresh();
            // A finished visit: ask how they paid now, while the owner has it in mind.
            if (next) setTake({ x: next, later: true });
            else setAdded(m);
          }}
        />
      )}
      {paid && paid.bookingId && (
        <AlreadyPaidSheet
          bookingId={paid.bookingId}
          first={first}
          title={paid.title}
          at={paid.at}
          onClose={() => setPaid(null)}
          onDone={(m) => {
            setPaid(null);
            setAdded(m);
          }}
        />
      )}
      {take && (
        <TakeSheet
          x={take.x}
          businessName={businessName}
          payLinks={payLinks}
          onClose={() => {
            if (take.later) setAdded(`${first} has ${naira(take.x.leftKobo)} left to pay. They're under People who owe you on Today.`);
            setTake(null);
          }}
          onLater={take.later ? () => (setAdded(`${first} has ${naira(take.x.leftKobo)} left to pay. They're under People who owe you on Today.`), setTake(null)) : undefined}
          onDone={(m) => {
            setTake(null);
            setAdded(m);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** An earlier day's booking they came to that was never marked paid: "They already paid". */
function unpaidEarlier(h: Client["history"][number], now: Date): boolean {
  return h.kind === "booking" && !!h.bookingId && !h.saleId && h.status === "came" && h.settled === false && watParts(h.at).day < watParts(now).day;
}

/** A booking they came to, paid in full before the visit, never finished on Today: its receipt finishes it. */
function paidUpNoBill(h: Client["history"][number]): boolean {
  return h.kind === "booking" && !!h.bookingId && !h.saleId && h.status === "came" && h.settled === true && h.paidKobo > 0;
}

/** A visit "Add to bill" works on: a booking or sale that happened or is coming, not a no-show, cancel or Tikka. */
function canAdd(h: Client["history"][number]): boolean {
  if (h.kind === "tikka" || h.pkg === "bought" || h.status === "no_show" || h.status === "cancelled") return false;
  return !!h.saleId || (h.kind === "booking" && !!h.bookingId && (h.status === "booked" || h.status === "came"));
}


/** "Change name": the one name for this number, on Today, Calendar and Customers. */
function ChangeName({ phone, name }: { phone: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" className="text-label -ml-1 inline-flex min-h-11 items-center px-1 text-brand underline underline-offset-4" onClick={() => (setValue(name), setOpen(true))}>
        Change name
      </button>
    );
  return (
    <form
      className="mt-2 grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveClientNameAction(phone, value).catch(() => ({ ok: false }));
          if (!r.ok) return setError("Couldn't save. Type at least 2 letters and try again.");
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <label className="grid gap-1">
        <span className="text-label">What you call them</span>
        <input className="input h-12" value={value} onChange={(e) => (setValue(e.target.value.slice(0, 30)), setError(""))} autoComplete="off" autoFocus />
        <span className="text-caption text-ink-muted">Shows for this number on Today, Calendar and Customers.</span>
      </label>
      <div className="flex gap-2">
        <button type="submit" className="btn min-h-11 flex-1 rounded-pill" disabled={pending || value.trim().length < 2}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          Save
        </button>
        <button type="button" className="btn btn-ghost min-h-11 rounded-pill" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

function Stat({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="rounded-md border border-line bg-surface-raised p-3">
      <span className="text-caption text-ink-muted">{label}</span>
      <b className={`block ${small ? "text-[15px]" : "text-code text-[16px]"}`}>{value}</b>
    </div>
  );
}

/** A customer saved before numbers were required: add their WhatsApp number and their visits join it. */
function AddNumber({ c }: { c: Client }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const ok = !!phoneKey(phone);
  return (
    <section className="grid gap-2.5 rounded-card border border-line bg-gold-soft p-4">
      <h2 className="text-title">Add their WhatsApp number</h2>
      <p className="text-body">{c.name} was saved without one, so you can&apos;t message them or send a receipt. Ask next time they come, or add it now.</p>
      <input aria-label={`${c.name}'s WhatsApp number`} className="input h-12" inputMode="tel" value={phone} onChange={(e) => (setPhone(e.target.value), setError(""))} placeholder="e.g. 0803 123 4567" autoComplete="off" />
      {phone.trim() && !ok && <p className="text-caption text-ink-muted">{PHONE_HINT}</p>}
      <button
        type="button"
        className="btn rounded-pill justify-self-start"
        disabled={pending || !ok}
        onClick={() =>
          start(async () => {
            const r = await matchWalkInAction(c.key, c.name, phone);
            if (!r.ok) return setError("That didn't work. Try again.");
            router.replace(`/app/leads/${encodeURIComponent(r.key)}`);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Save number
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

/** Their Tikka that's still to use: when it runs out, and whether it's booked yet. */
function OpenTikkaCard({ t, at }: { t: NonNullable<Client["openTikka"]>; at: Date }) {
  const by = t.expiresAt ? tikkaUseBy(t.expiresAt, at) : null;
  return (
    <section className={`grid gap-1 rounded-card border p-4 ${by?.soon ? "border-gold bg-gold-soft" : "border-line bg-surface-raised"}`} aria-label="Their Tikka">
      <p className="text-label text-ink-muted">Tikka to use</p>
      <p className="text-body font-semibold">{t.reward}</p>
      <p className="text-caption text-ink-muted">
        {by ? by.text : "No end date"}
        {t.extended ? " · given more time" : ""}
        {t.booked ? " · booked" : " · not booked yet"}
      </p>
    </section>
  );
}
