import Link from "next/link";
import { naira } from "@/lib/format";
import { koboToNaira } from "@/lib/pricing";
import type { PaymentTry } from "@/lib/payment-tries";
import { TRY_KIND, tryHistory, tryStatus } from "@/lib/payment-tries-text";

// Tikka admin's payment log: every checkout Tikka started with Paystack and what happened to it,
// newest first, with Paystack's own words and the customer's steps (lib/payment-tries.ts).

const money = (kobo: number) => naira(koboToNaira(kobo));
const TONE = { good: "bg-success-soft text-success", bad: "bg-danger-soft text-danger", wait: "bg-surface-sunken text-ink-muted" };

function when(iso: string): string {
  return new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function PaymentTries({ tries, showBusiness = true }: { tries: PaymentTry[]; showBusiness?: boolean }) {
  if (tries.length === 0) return <p className="text-body rounded-card border border-line bg-surface-raised p-4 text-ink-muted">No payment tries in the last 14 days.</p>;
  return (
    <ul className="grid gap-2">
      {tries.map((t) => {
        const s = tryStatus(t);
        const steps = tryHistory(t.history);
        return (
          <li key={t.reference} className="grid gap-1.5 rounded-card border border-line bg-surface-raised p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-body">
                <b className="font-mono">{money(t.amountKobo)}</b> · {TRY_KIND[t.kind] ?? "Payment"}
                {t.mode === "test" ? " · test" : ""}
              </span>
              <span className={`tag ${TONE[s.tone]}`}>{s.label}</span>
            </div>
            <p className="text-caption text-ink-muted">
              {when(t.createdAt)}
              {showBusiness && t.businessName ? (
                <>
                  {" · "}
                  <Link href={`/admin/b/${t.businessSlug}`} className="underline underline-offset-2">
                    {t.businessName}
                  </Link>
                </>
              ) : null}
              {t.service ? ` · ${t.service}${t.priceKobo ? ` (price ${money(t.priceKobo)})` : ""}` : ""}
              {t.email ? ` · ${t.email}` : ""}
            </p>
            <p className="text-body">{s.line}</p>
            {(steps.length > 0 || t.attempts !== null) && (
              <details className="text-caption text-ink-muted">
                <summary className="min-h-11 cursor-pointer content-center">
                  What they did{t.attempts !== null ? ` · ${t.attempts} ${t.attempts === 1 ? "attempt" : "attempts"}, ${t.errors ?? 0} ${t.errors === 1 ? "error" : "errors"}` : ""}
                </summary>
                {steps.length ? (
                  <ol className="grid gap-0.5 pl-1">
                    {steps.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ol>
                ) : (
                  <p>Paystack has no steps for this one.</p>
                )}
              </details>
            )}
            <p className="text-caption break-all font-mono text-ink-muted">{t.reference}</p>
          </li>
        );
      })}
    </ul>
  );
}
