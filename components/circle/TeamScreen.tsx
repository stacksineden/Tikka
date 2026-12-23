"use client";

// The team on one job (lib/circle.ts): who's in, and the one next thing for each person (ask, find
// someone else, tell them it's booked, mark as paid). Messages go from the owner's own WhatsApp. When
// everyone is in, the next thing is sending the customer the price.

import { Check, ChevronDown, Loader2, MessageCircle, Plus, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addToTeamAction, payTeamAction, removeFromTeamAction, teamSentAction } from "@/app/app/circle-actions";
import { markQuoteSentAction } from "@/app/app/quote-actions";
import { Sheet } from "@/components/today/Sheet";
import { askMessage, bookedMessage, jobStart, jobUrl, jobWhen, paidMessage, teamKobo, teamReady, teamStep, type CircleMember, type TeamRow, type TeamStep } from "@/lib/circle";
import { formatPhone } from "@/lib/clients";
import { naira } from "@/lib/format";
import { waLink } from "@/lib/leads";
import { quoteMessage, type Quote } from "@/lib/quotes";
import { MemberSheet } from "./MemberSheet";

const TAG: Record<TeamStep, { text: string; cls: string }> = {
  ask: { text: "Not asked yet", cls: "bg-surface-sunken text-ink-muted" },
  waiting: { text: "Waiting for an answer", cls: "bg-gold-soft text-gold-text" },
  replace: { text: "Can't make it", cls: "bg-danger-soft text-danger" },
  in: { text: "Said yes", cls: "bg-success-soft text-success" },
  tell: { text: "Said yes", cls: "bg-success-soft text-success" },
  pay: { text: "To pay", cls: "bg-gold-soft text-gold-text" },
  paid: { text: "Paid", cls: "bg-success-soft text-success" },
};

export function TeamScreen({ q, people, businessName, site, now, plus }: { q: Quote; people: CircleMember[]; businessName: string; site: string; now: string; plus: boolean }) {
  const team = q.team ?? [];
  const at = jobStart(q);
  const booked = q.status === "booked";
  const over = q.status === "ended" || q.status === "cancelled";
  const past = Date.parse(at) <= Date.parse(now);
  const [adding, setAdding] = useState<{ replaces?: TeamRow } | null>(null);
  const [said, setSaid] = useState<{ text: string; href?: string; label?: string } | null>(null);
  const total = q.job?.priceKobo ?? q.totalKobo;
  const keep = total - teamKobo(team);
  const ready = teamReady(team);
  const send = q.phone ? waLink(q.phone, quoteMessage(businessName, q)) : null;
  const allPaid = team.length > 0 && team.every((t) => t.paidAt);

  return (
    <>
      <div className="grid gap-1">
        <Link href="/app/quotes" className="text-label inline-flex min-h-11 items-center text-ink-muted">
          ← Quotes
        </Link>
        <h1 className="text-heading">{booked && past ? "Pay your circle" : `Your circle for ${q.firstName}`}</h1>
        <p className="text-body text-ink-muted">
          {q.title} · {jobWhen(at)}
          {q.place && ` · ${q.place}`}
        </p>
      </div>

      {said && (
        <div role="status" className="grid gap-2 rounded-md bg-success-soft px-4 py-3 text-success">
          <p className="text-body">{said.text}</p>
          {said.href && (
            <a href={said.href} target="_blank" rel="noopener" className="btn btn-secondary min-h-11 justify-self-start rounded-pill px-4 text-sm">
              <MessageCircle size={16} aria-hidden="true" /> {said.label}
            </a>
          )}
        </div>
      )}

      {over && <p className="text-body rounded-md bg-gold-soft px-4 py-3">{q.status === "cancelled" ? "You cancelled this quote" : "This price has ended"}, so everyone&apos;s link says the job isn&apos;t going ahead. Send a new price from Quotes to bring it back.</p>}

      {team.length > 0 ? (
        <ul className="grid gap-2">
          {team.map((t) => (
            <Person key={t.id} t={t} q={q} at={at} step={teamStep(t, q, new Date(now))} over={over} past={past} businessName={businessName} url={jobUrl(site, t.token)} onReplace={() => setAdding({ replaces: t })} onSaid={setSaid} />
          ))}
        </ul>
      ) : (
        <p className="text-body rounded-card border border-line bg-surface-raised px-4 py-5 text-ink-muted">Nobody is on this job but you.</p>
      )}

      {q.status === "waiting" && team.length > 0 && send && (
        <section className={`grid gap-3 rounded-card border px-4 py-4 ${ready ? "border-brand bg-surface-raised" : "border-line bg-surface-raised"}`}>
          <p className="text-body">
            {q.sentAt ? (
              `You've sent ${q.firstName} the price. You'll see it here when it's booked.`
            ) : ready ? (
              <>
                <b>Your circle is ready.</b> Now send {q.firstName} the price.
              </>
            ) : (
              `Wait for everyone to say yes, then send ${q.firstName} the price.`
            )}
          </p>
          <a href={send} target="_blank" rel="noopener" onClick={() => markQuoteSentAction(q.id)} className={`btn min-h-12 w-full ${ready && !q.sentAt ? "btn-primary btn-lg" : "btn-secondary"}`}>
            <MessageCircle aria-hidden="true" /> {q.sentAt ? "Send again" : ready ? `Send to ${q.firstName} on WhatsApp` : `Send ${q.firstName} the price anyway`}
          </a>
        </section>
      )}

      <dl className="text-body grid gap-1.5 rounded-card bg-surface-sunken px-4 py-3">
        <div className="flex justify-between gap-3">
          <dt>{q.firstName} pays you</dt>
          <dd>{naira(total / 100)}</dd>
        </div>
        {q.job && (
          <div className="flex justify-between gap-3">
            <dt>Paid so far</dt>
            <dd>{naira(q.job.paidKobo / 100)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt>Your circle gets</dt>
          <dd>{naira(teamKobo(team) / 100)}</dd>
        </div>
        <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-bold">
          <dt>You keep</dt>
          <dd>{naira(keep / 100)}</dd>
        </div>
      </dl>
      {booked && !allPaid && <p className="text-caption text-ink-muted">You pay each person from your own bank, then mark it here. Tikka doesn&apos;t move the money.</p>}

      {!over && plus && team.length < 12 && (
        <button type="button" className="btn btn-ghost min-h-12 rounded-pill" onClick={() => setAdding({})}>
          <Plus aria-hidden="true" /> Add someone else to this job
        </button>
      )}
      {adding && (
        <AddSheet
          q={q}
          people={people}
          replaces={adding.replaces}
          onClose={() => setAdding(null)}
          onAdded={(name) => (setAdding(null), setSaid({ text: `${name} is on the list. Now ask ${name}. ${q.firstName}'s price stays the same.` }))}
        />
      )}
    </>
  );
}

function Person({
  t, q, at, step, over, past, businessName, url, onReplace, onSaid,
}: {
  t: TeamRow;
  q: Quote;
  at: string;
  step: TeamStep;
  over: boolean;
  past: boolean;
  businessName: string;
  url: string;
  onReplace: () => void;
  onSaid: (s: { text: string; href?: string; label?: string } | null) => void;
}) {
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const tag = over && step !== "paid" ? null : TAG[step];
  const ask = waLink(t.phone, askMessage(businessName, t, at, url));
  const tell = waLink(t.phone, bookedMessage(businessName, t, at, url));
  const sent = (what: "ask" | "told") => start(async () => (await teamSentAction(t.id, what), router.refresh()));
  const pay = (paid: boolean) =>
    start(async () => {
      const r = await payTeamAction(t.id, paid);
      if (!r.ok) return setError(r.error);
      setMore(false);
      onSaid(
        paid
          ? { text: `Saved. ${t.name} is paid ${naira(t.kobo / 100)}, and it's in your Money as spent.`, href: waLink(t.phone, paidMessage(businessName, t, at, url)) ?? undefined, label: `Tell ${t.name}` }
          : { text: `${t.name} isn't marked as paid any more.` },
      );
      router.refresh();
    });
  const remove = () =>
    start(async () => {
      const r = await removeFromTeamAction(t.id);
      if (!r.ok) return setError(r.error);
      onSaid({ text: `${t.name} is off this job.${t.askedAt ? " Their link says so." : ""}` });
      router.refresh();
    });
  const main = "btn min-h-12 w-full rounded-pill";
  return (
    <li className="grid gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="min-w-0 flex-1">
          <b className="block text-[17px] [overflow-wrap:anywhere]">{t.name}</b>
          <span className="text-caption block text-ink-muted">
            {t.does} · gets {naira(t.kobo / 100)}
          </span>
        </span>
        {tag && <span className={`text-caption shrink-0 rounded-pill px-2.5 py-1 font-semibold ${tag.cls}`}>{tag.text}</span>}
      </div>
      {!over && step === "ask" && ask && (
        <a href={ask} target="_blank" rel="noopener" onClick={() => sent("ask")} className={`${main} btn-primary`}>
          <MessageCircle aria-hidden="true" /> Ask {t.name}
        </a>
      )}
      {!over && step === "tell" && tell && (
        <a href={tell} target="_blank" rel="noopener" onClick={() => sent("told")} className={`${main} btn-primary`}>
          <MessageCircle aria-hidden="true" /> Tell {t.name} it&apos;s booked
        </a>
      )}
      {!over && step === "replace" && !past && (
        <button type="button" onClick={onReplace} className={`${main} btn-primary`}>
          <UsersRound aria-hidden="true" /> Find someone else
        </button>
      )}
      {step === "pay" && (
        <button type="button" onClick={() => pay(true)} disabled={pending} className={`${main} btn-primary`}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} I&apos;ve paid {t.name} {naira(t.kobo / 100)}
        </button>
      )}
      <button type="button" className="text-caption -my-1 inline-flex min-h-11 items-center gap-1 justify-self-start text-ink-muted" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        <ChevronDown size={14} className={more ? "rotate-180" : ""} aria-hidden="true" /> {more ? "Less" : "More"}
      </button>
      {more && (
        <div className="grid gap-2">
          <p className="text-caption text-ink-muted">{formatPhone(t.phone)}</p>
          <div className="flex flex-wrap gap-2">
            {!over && step === "waiting" && ask && (
              <a href={ask} target="_blank" rel="noopener" onClick={() => sent("ask")} className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm">
                <MessageCircle size={16} aria-hidden="true" /> Ask again
              </a>
            )}
            {!over && step === "in" && q.status === "booked" && tell && (
              <a href={tell} target="_blank" rel="noopener" onClick={() => sent("told")} className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm">
                <MessageCircle size={16} aria-hidden="true" /> Send the details again
              </a>
            )}
            {q.status === "booked" && (step === "in" || step === "tell") && (
              <button type="button" onClick={() => pay(true)} disabled={pending} className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm">
                <Check size={16} aria-hidden="true" /> I&apos;ve paid them already
              </button>
            )}
            {!over && !t.paidAt && !past && step !== "replace" && (
              <button type="button" onClick={onReplace} className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm">
                Use someone else
              </button>
            )}
            {t.paidAt ? (
              <button type="button" onClick={() => pay(false)} disabled={pending} className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm">
                Not paid, undo
              </button>
            ) : (
              <button type="button" onClick={remove} disabled={pending} className="btn btn-ghost min-h-11 rounded-pill px-4 text-sm text-danger">
                Take {t.name} off
              </button>
            )}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

/** Someone from the circle (or new) for this job, in place of a person or as well. */
function AddSheet({ q, people, replaces, onClose, onAdded }: { q: Quote; people: CircleMember[]; replaces?: TeamRow; onClose: () => void; onAdded: (name: string) => void }) {
  const router = useRouter();
  const on = new Set((q.team ?? []).map((t) => t.memberId));
  const same = (m: CircleMember) => (replaces && m.does.toLowerCase() === replaces.does.toLowerCase() ? 0 : 1);
  // People who do the same thing first.
  const free = people.filter((m) => !on.has(m.id)).sort((a, b) => same(a) - same(b));
  const [who, setWho] = useState<CircleMember | null>(free.length === 1 ? free[0] : null);
  const [amount, setAmount] = useState(replaces ? String(replaces.kobo / 100) : "");
  const [newOne, setNewOne] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      if (!who) return setError("Pick someone first.");
      const r = await addToTeamAction(q.id, who.id, Number(amount) || 0, replaces?.id ?? null).catch(() => ({ ok: false as const, error: "Couldn't connect. Try again." }));
      if (!r.ok) return setError(r.error);
      router.refresh();
      onAdded(who.name);
    });
  return (
    <Sheet title={replaces ? `Who can do ${replaces.does.toLowerCase()}?` : "Who else is on this job?"} onClose={onClose}>
      <div className="grid gap-2">
        {(who && !free.some((m) => m.id === who.id) ? [who, ...free] : free).map((m) => (
          <button key={m.id} type="button" aria-pressed={who?.id === m.id} onClick={() => (setWho(m), setError(""))} className={`flex min-h-14 items-center justify-between gap-3 rounded-card border px-4 text-left ${who?.id === m.id ? "border-brand bg-brand-soft" : "border-line bg-surface"}`}>
            <span>
              <b className="block">{m.name}</b>
              <span className="text-caption text-ink-muted">{m.does}</span>
            </span>
            {who?.id === m.id && <Check size={20} className="shrink-0 text-brand" aria-hidden="true" />}
          </button>
        ))}
        <button type="button" className="btn btn-secondary min-h-12 rounded-pill" onClick={() => setNewOne(true)}>
          <Plus aria-hidden="true" /> Someone new
        </button>
      </div>
      {who && (
        <label className="grid gap-1.5">
          <span className="text-label">What {who.name} gets</span>
          <input className="input h-12" inputMode="numeric" value={amount} placeholder="₦" onChange={(e) => (setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 8)), setError(""))} />
          <span className="text-caption text-ink-muted">{q.firstName} still pays {naira((q.job?.priceKobo ?? q.totalKobo) / 100)}.</span>
        </label>
      )}
      {who && (
        <button type="button" className="btn btn-primary btn-lg w-full" disabled={pending} onClick={save}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Put {who.name} on the job
        </button>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
      {newOne && <MemberSheet does={replaces?.does} onClose={() => setNewOne(false)} onSaved={(m) => (setNewOne(false), setWho(m))} />}
    </Sheet>
  );
}

