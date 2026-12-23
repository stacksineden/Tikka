"use client";

import { Check, ChevronDown, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { payPersonAction, setPayAction, undoPayAction } from "@/app/app/team-pay-actions";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { Chip, NairaInput, PercentInput, Sheet } from "@/components/today/Sheet";
import { dayLabel } from "@/lib/bookings";
import { naira } from "@/lib/format";
import { payMessage, payRuleText, type Payout, type PersonPay } from "@/lib/team-pay";

// Team pay (docs/TEAM_PAY.md): one card per person, one button. The jobs, how they're paid and undo sit behind a tap.

const n = (kobo: number) => naira(kobo / 100);
const jobsText = (k: number) => `${k} ${k === 1 ? "job" : "jobs"}`;

type Open = null | { kind: "rule" | "pay"; x: PersonPay } | { kind: "paid"; x: PersonPay; kobo: number; spent: boolean } | { kind: "undo"; p: Payout };

export function TeamPayScreen({ people, payouts, business, locked }: { people: PersonPay[]; payouts: Payout[]; business: string; /** Tikka Plus is over: read only, undo still works. */ locked: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const show = (o: Open) => (setError(""), setOpen(o));
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, then: Open) =>
    start(async () => {
      setError("");
      const r = await fn().catch(() => ({ ok: false as const, error: "That didn't work. Try again." }));
      if (!r.ok) return setError(r.error);
      setOpen(then);
      router.refresh();
    });
  const total = people.reduce((s, x) => s + x.dueKobo, 0);

  return (
    <div className="grid gap-4">
      {!locked && people.some((x) => x.person.pay) && (
        <section className="rounded-card bg-brand-soft p-4" aria-label="To pay">
          <b className="block text-[30px] leading-tight tracking-[-0.01em]">{n(total)}</b>
          <p className="text-body text-ink-muted">{total > 0 ? "to pay your team for finished jobs" : "Nothing to pay right now"}</p>
        </section>
      )}

      {!locked &&
        people.map((x) => (
          <section key={x.person.id} className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={x.person.name}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-title truncate">{x.person.name}</h2>
                <p className="text-caption text-ink-muted">{x.person.pay ? payRuleText(x.person.pay) : "You haven't said how they're paid"}{x.person.removed ? " · off your list" : ""}</p>
              </div>
              {x.person.pay && <b className="shrink-0 text-[20px]">{n(x.dueKobo)}</b>}
            </div>
            {x.ready.length > 0 ? (
              <p className="text-body">
                {jobsText(x.ready.length)} done, worth {n(x.worthKobo)}
              </p>
            ) : (
              <p className="text-body text-ink-muted">{x.waiting.length ? "No finished jobs to pay yet." : "No jobs to pay. Say who's doing each booking on Today or Calendar."}</p>
            )}
            {!x.person.pay && !x.person.removed ? (
              <button type="button" className="btn min-h-12 w-full" onClick={() => show({ kind: "rule", x })}>
                Say how {x.person.name} is paid
              </button>
            ) : x.dueKobo > 0 ? (
              <button type="button" className="btn min-h-12 w-full" onClick={() => show({ kind: "pay", x })}>
                Pay {x.person.name} {n(x.dueKobo)}
              </button>
            ) : null}
            {(x.ready.length > 0 || x.waiting.length > 0 || (x.person.pay && !x.person.removed)) && (
              <details className="group">
                <summary className="text-label flex min-h-11 cursor-pointer list-none items-center gap-1 text-ink-muted">
                  See the jobs{x.waiting.length ? ` · ${x.waiting.length} waiting` : ""}
                  <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <ul className="divide-y divide-line">
                  {x.ready.map((j) => (
                    <li key={j.bookingId} className="flex items-start justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="text-body block">
                          {j.customer} · {j.service}
                        </span>
                        <span className="text-caption text-ink-muted">
                          {dayLabel(j.at)} · {n(j.worthKobo)}
                        </span>
                      </span>
                      {x.person.pay && <b className="text-body shrink-0">{n(j.earnKobo)}</b>}
                    </li>
                  ))}
                  {x.waiting.map((j) => (
                    <li key={j.bookingId} className="py-2.5">
                      <span className="text-body block text-ink-muted">
                        {j.customer} · {j.service}
                      </span>
                      <span className="text-caption text-gold-text">
                        {dayLabel(j.at)} · {j.waiting}
                      </span>
                    </li>
                  ))}
                </ul>
                {x.person.pay && !x.person.removed && (
                  <button type="button" className="text-label min-h-11 text-brand underline underline-offset-4" onClick={() => show({ kind: "rule", x })}>
                    Change how they&apos;re paid
                  </button>
                )}
              </details>
            )}
          </section>
        ))}

      {payouts.length > 0 && (
        <section className="grid gap-2" aria-labelledby="tp-paid">
          <h2 id="tp-paid" className="text-title">
            Paid
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">
            {payouts.map((p) => (
              <li key={p.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <span className="text-body block font-semibold">
                    {p.name} · {n(p.kobo)}
                  </span>
                  <span className="text-caption text-ink-muted">
                    {dayLabel(p.at)} · {jobsText(p.jobs)}
                    {p.spent ? "" : " · not on Money"}
                  </span>
                </span>
                <button type="button" className="text-label min-h-11 px-2 text-ink-muted" onClick={() => show({ kind: "undo", p })} aria-label={`Undo ${p.name}'s ${n(p.kobo)}`}>
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!locked && (
        <Link href="/app/settings/team#work" className="text-label inline-flex min-h-11 items-center justify-self-start text-brand underline underline-offset-4">
          Add someone or change your list
        </Link>
      )}

      {open?.kind === "rule" && (
        <Sheet title={`How is ${open.x.person.name} paid?`} onClose={() => setOpen(null)}>
          <RuleForm x={open.x} pending={pending} error={error} onSave={(kind, value) => run(() => setPayAction(open.x.person.id, kind, value), null)} />
        </Sheet>
      )}
      {open?.kind === "pay" && (
        <Sheet title={`Pay ${open.x.person.name}`} onClose={() => setOpen(null)}>
          <PayForm
            x={open.x}
            pending={pending}
            error={error}
            onPay={(amount, spent) =>
              run(
                () =>
                  payPersonAction(
                    open.x.person.id,
                    open.x.ready.map((j) => j.bookingId),
                    amount,
                    spent,
                  ),
                { kind: "paid", x: open.x, kobo: amount * 100, spent },
              )
            }
          />
        </Sheet>
      )}
      {open?.kind === "paid" && (
        <Sheet title={`Marked paid: ${n(open.kobo)}`} onClose={() => setOpen(null)}>
          <p className="text-body text-ink-muted">
            {jobsText(open.x.ready.length)} cleared for {open.x.person.name}.{open.spent ? " It's on Money as something you spent today." : ""}
          </p>
          <a className="btn btn-lg w-full rounded-pill" href={`https://wa.me/?text=${encodeURIComponent(payMessage(open.x.person.name, business, open.x.ready, open.kobo))}`} target="_blank" rel="noopener noreferrer">
            <ActionIcon kind="whatsapp" />
            Send {open.x.person.name} the breakdown
          </a>
          <button type="button" className="btn btn-secondary btn-lg w-full rounded-pill" onClick={() => setOpen(null)}>
            Done
          </button>
        </Sheet>
      )}
      {open?.kind === "undo" && (
        <Sheet title="Undo this payment?" onClose={() => setOpen(null)}>
          <p className="text-body text-ink-muted">
            {open.p.name}&apos;s {jobsText(open.p.jobs)} will show as not paid again{open.p.spent ? `, and the ${n(open.p.kobo)} comes off what you spent on Money` : ""}.
          </p>
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending} onClick={() => run(() => undoPayAction(open.p.id), null)}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Yes, undo it
          </button>
          <button type="button" className="btn btn-secondary btn-lg w-full rounded-pill" onClick={() => setOpen(null)}>
            Keep it
          </button>
          <Problem text={error} />
        </Sheet>
      )}
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="text-body text-danger">
      {text}
    </p>
  ) : null;
}

function RuleForm({ x, pending, error, onSave }: { x: PersonPay; pending: boolean; error: string; onSave: (kind: "share" | "job" | null, value: number) => void }) {
  const was = x.person.pay;
  const [kind, setKind] = useState<"share" | "job">(was?.kind ?? "share");
  const [percent, setPercent] = useState(was?.kind === "share" ? was.percent : 0);
  const [each, setEach] = useState(was?.kind === "job" ? was.kobo / 100 : 0);
  const value = kind === "share" ? percent : each;
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="How they're paid">
        <Chip on={kind === "share"} onClick={() => setKind("share")}>
          A share of each job
        </Chip>
        <Chip on={kind === "job"} onClick={() => setKind("job")}>
          Same amount for each job
        </Chip>
      </div>
      {kind === "share" ? <PercentInput id="tp-percent" value={percent} onChange={setPercent} label="Their share" /> : <NairaInput id="tp-each" value={each} onChange={setEach} label="Amount for each job" />}
      {value > 0 && (
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
          On a ₦20,000 job, {x.person.name} gets <b>{kind === "share" ? naira(200 * percent) : naira(each)}</b>.
        </p>
      )}
      <p className="text-caption text-ink-muted">
        {was ? "This changes what they haven't been paid for yet. What you've already paid stays the same. " : ""}On a salary? Add it as a regular cost on Money instead.
      </p>
      <Problem text={error} />
      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending || !(value > 0)} onClick={() => onSave(kind, value)}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Save
      </button>
      {was && (
        <button type="button" className="text-label min-h-11 text-ink-muted" disabled={pending} onClick={() => onSave(null, 0)}>
          Stop working out their pay
        </button>
      )}
    </>
  );
}

function PayForm({ x, pending, error, onPay }: { x: PersonPay; pending: boolean; error: string; onPay: (naira: number, spent: boolean) => void }) {
  const due = Math.round(x.dueKobo / 100);
  const [amount, setAmount] = useState(due);
  const [spent, setSpent] = useState(true);
  return (
    <>
      <p className="text-body text-ink-muted">Pay them the way you always do, then mark it here. Tikka doesn&apos;t move the money.</p>
      <div>
        <label htmlFor="tp-amount" className="text-label mb-1.5 block">
          What you paid
        </label>
        <NairaInput id="tp-amount" value={amount} onChange={setAmount} label="What you paid" />
        <p className="text-caption mt-1.5 text-ink-muted">
          {amount === due ? `For ${jobsText(x.ready.length)}. Change it for a bonus or money you already gave.` : `Their jobs come to ${naira(due)}. Paying ${naira(amount)} still clears ${x.ready.length === 1 ? "that job" : `all ${x.ready.length} jobs`}.`}
        </p>
      </div>
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-brand" checked={spent} onChange={(e) => setSpent(e.target.checked)} />
        <span className="text-body">
          Count it in what I spent
          <span className="text-caption block text-ink-muted">Untick it if you&apos;ve already added it on Money.</span>
        </span>
      </label>
      <Problem text={error} />
      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending || !(amount > 0)} onClick={() => onPay(amount, spent)}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} I&apos;ve paid {naira(amount)}
      </button>
    </>
  );
}
