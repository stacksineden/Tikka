"use client";

// On the customer's booking pass (lib/pass-job.ts): the business can't do it and suggests someone. They
// see that person's work and say yes or no. Nothing moves and no details are shared before a yes.

import { ArrowUpRight, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { whatsappLink } from "@/lib/booking";
import { linkLabel, low, type PassOffer } from "@/lib/pass-job";

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const PROBLEM: Record<string, string> = { off: "This has changed. Refresh the page, or message the business.", slow_down: "Too many taps. Wait a little and try again." };

export function PassOfferCard({ token, offer: o, business, service, when }: { token: string; offer: PassOffer; business: string; service: string; when: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState("");
  const who = o.name.trim().split(/\s+/)[0];
  const work = o.slug ? `/${o.slug}` : o.workLink;
  async function say(yes: boolean) {
    setBusy(yes ? "yes" : "no");
    setError("");
    try {
      const res = await fetch("/api/job/agree", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, yes }) });
      const data = (await res.json()) as { ok: boolean; reason?: string };
      if (data.ok) router.refresh();
      else setError(PROBLEM[data.reason ?? ""] ?? "That didn't work. Try again.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    }
    setBusy(null);
  }
  const money = (
    <ul className="text-body grid gap-1 rounded-md bg-surface-sunken px-4 py-3">
      <li>
        Same price: <b>{naira(o.totalKobo)}</b>
      </li>
      {o.paidKobo > 0 && (
        <li>
          The {naira(o.paidKobo)} you paid {business} still counts
        </li>
      )}
      <li>{o.leftKobo > 0 ? `You pay ${who} ${naira(o.leftKobo)}` : "Nothing more to pay"}</li>
    </ul>
  );
  const see = work && (
    <a href={work} target="_blank" rel="noopener noreferrer nofollow" className="biz-btn min-h-12 w-full border border-line-strong">
      See {who}&apos;s work <ArrowUpRight size={18} aria-hidden="true" />
      <span className="sr-only">{o.workLink ? linkLabel(o.workLink) : ""}</span>
    </a>
  );
  const where = o.home ? `${who} comes to you, like ${business} would.` : `It's at ${who}'s place${o.area ? ` in ${o.area}` : ""}, not at ${business}.`;
  if (o.state === "moved")
    return (
      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={`Your booking is with ${who}`}>
        <h2 className="biz-serif text-[24px] leading-tight">{who} is doing your {low(service)}</h2>
        <p className="text-body">
          {when}. {where} {!o.home && `${who} will send you the address.`}
        </p>
        {money}
        {o.newToken && (
          <a href={`/bk/${o.newToken}`} className="biz-btn min-h-[52px] w-full bg-ink text-surface-raised">
            Open your new booking pass
          </a>
        )}
        {o.phone && (
          <a href={whatsappLink(o.phone, `Hi ${who}, ${business} told me you're doing my ${low(service)} on ${when}.`)} target="_blank" rel="noopener noreferrer" className={`biz-btn min-h-[52px] w-full ${o.newToken ? "border border-line-strong" : "bg-ink text-surface-raised"}`}>
            <ActionIcon kind="whatsapp" />
            Message {who}
          </a>
        )}
      </section>
    );
  if (o.state === "refused") return <p className="text-body rounded-md bg-surface-sunken px-4 py-3">You&apos;re staying with {business}. They&apos;ll message you about it.</p>;
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={`${business} suggests ${who}`}>
      <h2 className="biz-serif text-[24px] leading-tight">
        {business} can&apos;t make it, and suggests {who}
      </h2>
      <p className="text-body">
        Same day and time: {when}. {where}
      </p>
      {money}
      {see}
      <button type="button" disabled={!!busy} onClick={() => say(true)} className="biz-btn min-h-[52px] w-full" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
        {busy === "yes" && <Loader2 className="animate-spin" aria-hidden="true" />} Yes, {who} can do it
      </button>
      <button type="button" disabled={!!busy} onClick={() => say(false)} className="biz-btn min-h-12 w-full border border-line-strong">
        {busy === "no" && <Loader2 className="animate-spin" aria-hidden="true" />} No, thank you
      </button>
      <p className="text-caption text-ink-muted">
        If you say yes, {who} gets your name, number{o.home ? ", address" : ""} and this booking, and you get {who}&apos;s number.
      </p>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
