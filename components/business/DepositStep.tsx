"use client";

// The last screen of a booking when there's something to pay now (27 Dec 2026). Clients were stopping
// here: it read like a contract. Now it says what to pay, what's left, when and where; the price in parts,
// the business's rules and the service's own words are a tap away. The tick stays until Tikka's lawyer
// says a line by the button is enough.

import { ChevronDown, ShieldCheck } from "lucide-react";

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

export interface DepositStepProps {
  business: string;
  service: string;
  about?: string;
  rules: string[];
  idChecked: boolean;
  when: string;
  person?: string;
  where: string;
  lines: { label: string; naira: number }[];
  total: number;
  /** Travel is agreed on WhatsApp later, so it isn't in the total. */
  agreeTravel: boolean;
  /** Left to pay on the day. */
  rest: number;
  day: string;
  payNow: number;
  /** Tikka's fee inside payNow, when the client pays it. */
  fee: number;
  /** Everything is paid now, not only a deposit. */
  allNow: boolean;
  /** They missed bookings here before (no-show protection). */
  notice: string | null;
  friend?: { from: string; welcome: string } | null;
  /** They may pay it all instead of the deposit. */
  payAll: { on: boolean; amount: number; set: (on: boolean) => void } | null;
  how: "transfer" | "paystack" | null;
  accepted: boolean;
  onAccept: (on: boolean) => void;
}

export function DepositStep(p: DepositStepProps) {
  const what = p.allNow ? "payment" : "deposit";
  return (
    <>
      {p.notice && <p className="text-body rounded-md bg-gold-soft px-4 py-3">{p.notice}</p>}

      <div className="grid gap-4 rounded-card border border-line bg-surface-raised p-4">
        <div className="grid gap-0.5">
          <span className="text-label text-ink-muted">Pay now</span>
          <b className="text-[34px] leading-tight" style={{ color: "var(--bf-acc)" }}>
            {naira(p.payNow)}
          </b>
          <span className="text-body">
            {p.allNow ? (p.agreeTravel ? "Only the travel you agree is left to pay." : "Nothing more to pay after this.") : `${naira(p.rest)}${p.agreeTravel ? " plus travel" : ""} left to pay ${p.day}.`}
          </span>
          {p.fee > 0 && <span className="text-caption text-ink-muted">Includes a {naira(p.fee)} booking fee.</span>}
          {p.payAll && (
            <button type="button" onClick={() => p.payAll!.set(!p.payAll!.on)} className="text-label min-h-11 justify-self-start underline underline-offset-4">
              {p.payAll.on ? "Pay only the deposit" : `Pay all ${naira(p.payAll.amount)} now instead`}
            </button>
          )}
        </div>
        <div className="grid gap-0.5 border-t border-line pt-3.5">
          <b className="text-body">{p.when}</b>
          <span className="text-body text-ink-muted">
            {p.person ? `With ${p.person} · ` : ""}
            {p.where}
          </span>
        </div>
      </div>

      {p.friend && (
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
          From {p.friend.from}&apos;s link: you get <b>{p.friend.welcome}</b>. It&apos;s taken off at your visit.
        </p>
      )}

      {p.how && (
        <p className="text-body">
          {p.how === "transfer" ? (
            <>Next, you&apos;ll see {p.business}&apos;s account to send it to. We keep your time for 30 minutes.</>
          ) : (
            <>
              Paying by transfer? Send <b>exactly {naira(p.payNow)}</b>. Paystack sends any other amount back to you.
            </>
          )}
        </p>
      )}
      {p.idChecked && (
        <p className="text-caption flex items-start gap-2 text-ink-muted">
          <ShieldCheck size={18} className="shrink-0" aria-hidden="true" /> ID checked by Tikka: we checked the ID of the person who runs {p.business}.
        </p>
      )}

      <div className="divide-y divide-line rounded-card border border-line bg-surface-raised px-4">
        <Fold title={`Full price ${naira(p.total)}${p.agreeTravel ? ", before travel" : ""}`}>
          {p.lines.map((l) => (
            <span key={l.label} className="flex justify-between gap-4">
              <span>{l.label}</span>
              <span className="shrink-0">{naira(l.naira)}</span>
            </span>
          ))}
          {p.agreeTravel && <span>Travel is agreed with you on WhatsApp.</span>}
        </Fold>
        {p.about && (
          <Fold title={`About ${p.service}`}>
            <span className="whitespace-pre-line">{p.about}</span>
          </Fold>
        )}
        {p.rules.length > 0 && (
          <Fold title="Booking rules">
            {p.rules.map((r) => (
              <span key={r}>{r}</span>
            ))}
          </Fold>
        )}
      </div>

      <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-card border border-line-strong bg-surface-raised px-4 py-3">
        <input type="checkbox" className="size-6 shrink-0 accent-(--bf-acc)" checked={p.accepted} onChange={(e) => p.onAccept(e.target.checked)} />
        <span className="text-body">
          I accept {p.rules.length > 0 ? "the booking rules, and that " : "that "}the {what}
          {p.fee > 0 ? " and booking fee aren't" : " isn't"} refunded.
        </span>
      </label>
      {!p.accepted && <p className="text-caption -mt-3 text-ink-muted">Tick this to pay.</p>}
    </>
  );
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="text-label flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={18} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="text-body grid gap-1.5 pb-3.5 text-ink-muted">{children}</div>
    </details>
  );
}
