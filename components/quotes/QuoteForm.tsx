"use client";

// Send a quote (lib/quotes.ts): who, what it's for, the day and time, where, what's included with
// its price, and the deposit that holds the date. One screen, top to bottom, like a price written
// on WhatsApp; the note and how long the price lasts sit under More options. Saving goes back to
// Quotes with the Send button ready (phones only open WhatsApp from a tap).

import { YOUR_CIRCLE } from "@/lib/features";
import { ChevronDown, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveQuoteAction } from "@/app/app/quote-actions";
import { TeamFields, type TeamPick } from "@/components/circle/TeamFields";
import type { CircleMember } from "@/lib/circle";
import { PHONE_HINT } from "@/lib/phone";
import { watInstant, watParts } from "@/lib/bookings";
import { phoneKey } from "@/lib/clients";
import { naira } from "@/lib/format";
import { requestPrefill, requestSummary, type QuoteRequest } from "@/lib/quote-requests";
import { partsProblem, todayWat, type QuotePart } from "@/lib/quote-parts";
import { PartsFields } from "./PartsFields";
import { DEFAULT_QUOTE_DAYS, QUOTE_DAYS, QUOTE_LIMITS, QUOTE_PROBLEM_TEXT, quoteProblem, quoteTotal, suggestDeposit, type Quote, type QuoteLine } from "@/lib/quotes";

export interface QuickLine {
  label: string;
  kobo: number;
}

type Row = { label: string; amount: string };

const LENGTHS = [
  { minutes: 60, label: "1 hour" },
  { minutes: 90, label: "1½ hours" },
  { minutes: 120, label: "2 hours" },
  { minutes: 180, label: "3 hours" },
  { minutes: 240, label: "4 hours" },
  { minutes: 360, label: "6 hours" },
  { minutes: 480, label: "8 hours" },
];

const toKobo = (s: string) => Math.round((Number(s.replace(/[^\d.]/g, "")) || 0) * 100);
const toAmount = (kobo: number) => (kobo ? String(kobo / 100) : "");

export function QuoteForm({
  quote,
  quick,
  minDay,
  request,
  startLines = [],
  people = [],
  plus = false,
  withTeam = false,
}: {
  quote?: Quote;
  quick: QuickLine[];
  minDay: string;
  /** Answering a bride's request (Get a quote): the form starts from it, and saving closes it. */
  request?: QuoteRequest;
  /** The first lines, from the service she asked about (requestLines()). */
  startLines?: QuickLine[];
  /** The owner's circle (lib/circle.ts), and whether they can bring a team (Tikka Plus). */
  people?: CircleMember[];
  plus?: boolean;
  withTeam?: boolean;
}) {
  const router = useRouter();
  const startParts = quote ? watParts(quote.startsAt) : null;
  const from = request ? requestPrefill(request) : null;
  const local = (e164?: string) => (e164?.startsWith("+234") ? "0" + e164.slice(4) : (e164 ?? ""));
  const [name, setName] = useState(quote?.firstName ?? from?.firstName ?? "");
  const [phone, setPhone] = useState(local(quote?.phone ?? from?.phone));
  const [title, setTitle] = useState(quote?.title ?? from?.title ?? "");
  const [day, setDay] = useState(startParts && startParts.day >= minDay ? startParts.day : from?.date && from.date >= minDay ? from.date : "");
  const [time, setTime] = useState(startParts ? `${String(Math.floor(startParts.minute / 60)).padStart(2, "0")}:${String(startParts.minute % 60).padStart(2, "0")}` : "06:00");
  const [wholeDay, setWholeDay] = useState(quote?.wholeDay ?? true);
  const [minutes, setMinutes] = useState(quote?.minutes ?? 120);
  const [place, setPlace] = useState(quote?.place ?? from?.place ?? "");
  const first = quote?.lines.length ? quote.lines : startLines;
  const [rows, setRows] = useState<Row[]>(first.length ? first.map((l) => ({ label: l.label, amount: toAmount(l.kobo) })) : [{ label: "", amount: "" }]);
  const [deposit, setDeposit] = useState<string | null>(quote ? toAmount(quote.depositKobo) : null);
  const [parts, setParts] = useState<QuotePart[]>(quote?.parts ?? []);
  const [today] = useState(() => todayWat(new Date()));
  const [note, setNote] = useState(quote?.note ?? "");
  const [days, setDays] = useState<number>(DEFAULT_QUOTE_DAYS);
  const [more, setMore] = useState(!!quote?.note);
  const [showQuick, setShowQuick] = useState(false);
  const [picks, setPicks] = useState<TeamPick[]>((quote?.team ?? []).map((t) => ({ memberId: t.memberId, name: t.name, does: t.does, amount: toAmount(t.kobo), paid: !!t.paidAt })));
  const [teamOpen, setTeamOpen] = useState(withTeam && plus);
  const [showTeam, setShowTeam] = useState(quote?.showTeam !== false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const lines: QuoteLine[] = rows.map((r) => ({ label: r.label, kobo: toKobo(r.amount) }));
  const team = picks.map((p) => ({ memberId: p.memberId, kobo: toKobo(p.amount) }));
  const teamKobo = team.reduce((n, t) => n + t.kobo, 0);
  // With a team, the customer pays the owner's own prices and the team's together.
  const total = quoteTotal(lines) + teamKobo;
  // Until the owner types a deposit, it follows the total: half, like event days.
  const depositKobo = deposit === null ? suggestDeposit(total) : toKobo(deposit);
  const p = phoneKey(phone);
  const [h, m] = time.split(":").map(Number);
  const startsAt = day ? new Date(watInstant(day, (h || 0) * 60 + (m || 0))).toISOString() : "";

  const setRow = (i: number, patch: Partial<Row>) => (setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r))), setError(""));
  const addRow = (r: Row = { label: "", amount: "" }) =>
    setRows((rs) => {
      // Fill the empty row the form starts with before adding another.
      const blank = rs.findIndex((x) => !x.label.trim() && !x.amount.trim());
      if (blank >= 0 && (r.label || r.amount)) return rs.map((x, j) => (j === blank ? r : x));
      return rs.length >= QUOTE_LIMITS.lines ? rs : [...rs, r];
    });

  function save() {
    const input = {
      firstName: name,
      phone: p ?? "",
      title,
      startsAt,
      wholeDay,
      minutes,
      place: place.trim() || undefined,
      lines,
      depositKobo,
      parts,
      note: note.trim() || undefined,
      days,
      team,
      showTeam,
    };
    const problem = quoteProblem(input, new Date());
    if (problem) return setError((problem === "bad_parts" && partsProblem(parts, total, depositKobo, day, today)) || QUOTE_PROBLEM_TEXT[problem]);
    start(async () => {
      const r = await saveQuoteAction(quote?.id ?? null, input, request?.id).catch(() => ({ kind: "error" as const }));
      if (r.kind === "saved") {
        // A team is asked first; then the price goes out.
        router.push(team.length ? `/app/quotes/${encodeURIComponent(r.id)}/team` : `/app/quotes?saved=${encodeURIComponent(r.id)}`);
        return;
      }
      setError(r.kind in QUOTE_PROBLEM_TEXT ? QUOTE_PROBLEM_TEXT[r.kind as keyof typeof QUOTE_PROBLEM_TEXT] : "Couldn't save the quote. Try again.");
    });
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-1">
        <h1 className="text-heading">{quote ? "Change the quote" : request ? `Send ${request.firstName} a quote` : "Send a quote"}</h1>
        <p className="text-body text-ink-muted">
          {quote ? `${quote.firstName}'s link shows the new price as soon as you save.` : "Write it like you would on WhatsApp. They get a link with everything, and pay the deposit there to hold the date."}
        </p>
      </div>
      {request && (
        <div className="grid gap-1 rounded-md bg-surface-sunken px-3 py-3">
          <span className="text-label">What {request.firstName} asked for</span>
          <span className="text-body">{requestSummary(request)}</span>
          {request.note && <span className="text-body text-ink-muted">&ldquo;{request.note}&rdquo;</span>}
          <span className="text-caption text-ink-muted">We filled in what we could. Add your prices below.</span>
        </div>
      )}

      <fieldset className="grid gap-3">
        <legend className="text-[19px] mb-2 font-bold">Who is it for?</legend>
        <label className="grid gap-1.5">
          <span className="text-label">Their name</span>
          <input className="input h-12" value={name} onChange={(e) => (setName(e.target.value.slice(0, QUOTE_LIMITS.name)), setError(""))} autoComplete="off" placeholder="e.g. Ada" />
        </label>
        <label className="grid gap-1.5">
          <span className="text-label">Their WhatsApp number</span>
          <input className="input h-12" inputMode="tel" value={phone} onChange={(e) => (setPhone(e.target.value), setError(""))} autoComplete="off" placeholder="e.g. 0803 123 4567" />
          {phone.trim() && !p && <span className="text-caption text-ink-muted">{PHONE_HINT}</span>}
        </label>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="text-[19px] mb-2 font-bold">What&apos;s it for?</legend>
        <input className="input h-12" aria-label="What it's for" value={title} onChange={(e) => (setTitle(e.target.value.slice(0, QUOTE_LIMITS.title)), setError(""))} placeholder="e.g. Wedding makeup" />
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="text-[19px] mb-2 font-bold">When?</legend>
        <input type="date" aria-label="The day" className="input h-12" value={day} min={minDay} onChange={(e) => (setDay(e.target.value), setError(""))} />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={wholeDay} onClick={() => setWholeDay(true)} className={`min-h-12 rounded-card border px-2 text-sm font-semibold ${wholeDay ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface"}`}>
            The whole day
          </button>
          <button type="button" aria-pressed={!wholeDay} onClick={() => setWholeDay(false)} className={`min-h-12 rounded-card border px-2 text-sm font-semibold ${!wholeDay ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface"}`}>
            A set time
          </button>
        </div>
        <p className="text-caption -mt-1 text-ink-muted">{wholeDay ? "Weddings and events: the day is kept for them once they pay." : "Like a shoot: only that time is kept."}</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1.5">
            <span className="text-label">{wholeDay ? "Call time" : "Starts at"}</span>
            <input type="time" step={1800} className="input h-12" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          {!wholeDay && (
            <label className="grid gap-1.5">
              <span className="text-label">How long</span>
              <select className="input h-12" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                {LENGTHS.map((l) => (
                  <option key={l.minutes} value={l.minutes}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label className="grid gap-1.5">
          <span className="text-label">Where (optional)</span>
          <input className="input h-12" value={place} onChange={(e) => setPlace(e.target.value.slice(0, QUOTE_LIMITS.place))} placeholder="e.g. Ikoyi, or the venue's name" />
        </label>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="text-[19px] mb-1 font-bold">What&apos;s included</legend>
        <p className="text-caption -mt-1 text-ink-muted">{picks.length ? "Your own work and its price. Your circle goes below." : "One line for each person or thing, with its price. Add transport here too."}</p>
        <ul className="grid gap-2">
          {rows.map((r, i) => (
            <li key={i} className="grid grid-cols-[1fr_6.5rem_2.75rem] items-center gap-1.5">
              <input className="input h-12" aria-label={`Line ${i + 1}`} value={r.label} onChange={(e) => setRow(i, { label: e.target.value.slice(0, QUOTE_LIMITS.label) })} placeholder={i === 0 ? "e.g. Bride: glam + gele" : "e.g. 4 bridesmaids: glam"} />
              <input className="input h-12" aria-label={`Price for line ${i + 1}`} inputMode="numeric" value={r.amount} onChange={(e) => setRow(i, { amount: e.target.value.replace(/[^\d]/g, "").slice(0, 10) })} placeholder="₦" />
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center justify-self-end rounded-pill text-ink-muted"
                aria-label={`Remove line ${i + 1}`}
                onClick={() => setRows((rs) => (rs.length === 1 ? [{ label: "", amount: "" }] : rs.filter((_, j) => j !== i)))}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" onClick={() => addRow()} disabled={rows.length >= QUOTE_LIMITS.lines}>
            <Plus size={16} aria-hidden="true" /> Add a line
          </button>
          {quick.length > 0 && (
            <button type="button" className="btn btn-ghost min-h-11 rounded-pill px-4 text-sm" onClick={() => setShowQuick((s) => !s)} aria-expanded={showQuick}>
              <ChevronDown size={16} className={showQuick ? "rotate-180" : ""} aria-hidden="true" /> From your services
            </button>
          )}
        </div>
        {showQuick && (
          <div className="flex flex-wrap gap-2">
            {quick.map((q, i) => (
              <button key={i} type="button" className="min-h-11 rounded-pill border border-line bg-surface px-3 text-left text-sm" onClick={() => addRow({ label: q.label, amount: toAmount(q.kobo) })}>
                {q.label} <span className="text-ink-muted">· {naira(q.kobo / 100)}</span>
              </button>
            ))}
          </div>
        )}
        {!picks.length && (
          <p className="flex items-baseline justify-between rounded-card bg-surface-sunken px-4 py-3">
            <span className="text-label">Total</span>
            <b className="text-[20px]">{naira(total / 100)}</b>
          </p>
        )}
      </fieldset>

      {/* Hidden (lib/features.ts), except for an owner already using it. */}
      {(YOUR_CIRCLE || picks.length > 0 || people.length > 0) && (
        <TeamFields
          picks={picks}
          onChange={(p) => (setPicks(p), setError(""))}
          people={people}
          plus={plus}
          open={teamOpen}
          onOpen={() => setTeamOpen(true)}
          showTeam={showTeam}
          onShowTeam={setShowTeam}
          customer={name}
          totalKobo={total}
          teamKobo={teamKobo}
        />
      )}

      <fieldset className="grid gap-2">
        <legend className="text-[19px] mb-1 font-bold">Deposit to hold the date</legend>
        <p className="text-caption -mt-1 text-ink-muted">They pay this on the link. The date is theirs once it&apos;s paid.</p>
        <input className="input h-12" inputMode="numeric" aria-label="Deposit" value={deposit ?? toAmount(depositKobo)} onChange={(e) => (setDeposit(e.target.value.replace(/[^\d]/g, "").slice(0, 10)), setError(""))} placeholder="₦0 for no deposit" />
        {total > 0 && (
          <p className="text-caption text-ink-muted">
            {depositKobo > 0 ? `${naira((total - Math.min(depositKobo, total)) / 100)} left to pay after it.` : "No deposit: they book it with one tap and pay you later."}
          </p>
        )}
      </fieldset>

      <PartsFields parts={parts} onChange={(p) => (setParts(p), setError(""))} totalKobo={total} depositKobo={depositKobo} day={day} today={today} />

      <div className="grid gap-3">
        <button type="button" className="text-label inline-flex min-h-11 items-center gap-1 text-ink-muted" onClick={() => setMore((s) => !s)} aria-expanded={more}>
          <ChevronDown size={16} className={more ? "rotate-180" : ""} aria-hidden="true" /> More options
        </button>
        {more && (
          <>
            <label className="grid gap-1.5">
              <span className="text-label">A note for them (optional)</span>
              <textarea className="input min-h-24 py-3" value={note} onChange={(e) => setNote(e.target.value.slice(0, QUOTE_LIMITS.note))} placeholder="e.g. Touch-up kit included. Early call fee covers 4am start." />
            </label>
            <fieldset className="grid gap-1.5">
              <legend className="text-label mb-1.5">The price lasts</legend>
              <div className="grid grid-cols-3 gap-2">
                {QUOTE_DAYS.map((d) => (
                  <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`min-h-12 rounded-card border text-sm font-semibold ${days === d ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface"}`}>
                    {d} days
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
      </div>

      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {quote ? "Save the new price" : picks.length ? "Save, then ask your circle" : "Save, then send"}
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
