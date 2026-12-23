"use client";

// NEW DIRECTION: turn the money alerts on for this phone, and send one now to see it. "Send it now"
// shows the real notification on this phone straight away (no waiting for 8pm or Sunday).

import { Bell, BellRing, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { previewMiddayCheckin, previewMoneyAlert, previewMorningBrief, previewTomorrowReminder, previewWaitingNudge, saveMoneyPhoneAction } from "@/app/app/money-alert-actions";
import { pushStateAction, savePushAction, testPayPushAction } from "@/app/push-actions";

type State = "checking" | "unsupported" | "off" | "on" | "blocked";

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * `real`: a real business. "On" then means Tikka's server has this phone saved (push_subscribed()),
 * not only that the browser allows notifications, so "₦X paid" alerts really reach it (28 Nov 2026:
 * an owner saw "Alerts are on" and got no payment alerts).
 */
export function MoneyAlerts({ vapidKey, real = false }: { vapidKey?: string; real?: boolean }) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      if (!("Notification" in window) || !("serviceWorker" in navigator)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      if (Notification.permission !== "granted") return setState("off");
      if (!real) return setState("on");
      // Allowed in the browser: on only if the server has this phone.
      try {
        const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
        const on = sub ? (await pushStateAction(sub.endpoint)).on : false;
        if (live) setState(on ? "on" : "off");
      } catch {
        if (live) setState("off");
      }
    }, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [real]);

  async function turnOn() {
    setBusy("on");
    setNote("");
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      const p = await Notification.requestPermission();
      if (p !== "granted") {
        setState(p === "denied" ? "blocked" : "off");
        return;
      }
      if (real) {
        // A real business: the server must save this phone, or payment alerts can't reach it.
        if (!vapidKey) {
          setState("off");
          return setNote("Alerts aren't ready on Tikka yet. Message Tikka on WhatsApp.");
        }
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) }));
        const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
        const r = await savePushAction({ endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth });
        if (!r.ok) {
          setState("off");
          return setNote(r.reason === "not_owner" ? "Only the business owner can turn on these alerts." : r.reason === "off" ? "Alerts aren't ready on Tikka yet. Message Tikka on WhatsApp." : "That didn't go through. Try again.");
        }
        setState("on");
        return setNote("Alerts are on. Tap Test a payment alert to check.");
      }
      setState("on");
      // With the push keys set, this phone also gets the 8pm and Sunday alerts on schedule.
      if (vapidKey) {
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
        await saveMoneyPhoneAction(sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } });
      }
    } catch {
      setNote("That didn't work on this browser. Try Chrome, or on iPhone add Tikka to your home screen first.");
    } finally {
      setBusy(null);
    }
  }

  // Through Tikka's server, like a real payment: proves this phone gets "₦X paid" alerts.
  async function testPay() {
    setBusy("pay");
    setNote("");
    try {
      const r = await testPayPushAction();
      if (r.sent > 0) setNote("Sent. It should show on this phone in a few seconds. If it doesn't, turn alerts on again.");
      else {
        setState("off");
        setNote("This phone isn't connected for payment alerts. Turn alerts on again.");
      }
    } catch {
      setNote("That didn't go through. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function sendNow(kind: "evening" | "weekly" | "tomorrow" | "midday" | "morning" | "waiting") {
    setBusy(kind);
    setNote("");
    try {
      const alert = kind === "tomorrow" ? await previewTomorrowReminder() : kind === "midday" ? await previewMiddayCheckin() : kind === "morning" ? await previewMorningBrief() : kind === "waiting" ? await previewWaitingNudge() : await previewMoneyAlert(kind);
      if (!alert) return setNote(kind === "tomorrow" ? "Nothing booked for tomorrow, so no reminder." : "Nothing to send yet.");
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await reg.showNotification(alert.title, { body: alert.body, tag: (alert as { tag?: string }).tag ?? `money-${kind}`, icon: "/brand/tikka-app-icon-192.png", data: { url: alert.url } });
      setNote("Sent. Check your notifications.");
    } catch {
      setNote("Couldn't show it on this browser.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
      {state === "on" ? (
        <>
          <p className="text-body flex items-center gap-2">
            <BellRing size={20} className="text-success" aria-hidden="true" /> Alerts are on for this phone: payments, your day ahead at 7am, how it&apos;s going at 1pm, tomorrow&apos;s appointments at 6pm, and your 8pm and Sunday money.
          </p>
          <div className="flex flex-wrap gap-2">
            {real && (
              <button type="button" className="btn btn-secondary rounded-pill" disabled={!!busy} onClick={testPay}>
                {busy === "pay" && <Loader2 className="animate-spin" aria-hidden="true" />} Test a payment alert
              </button>
            )}
            <button type="button" className="btn btn-secondary rounded-pill" disabled={!!busy} onClick={() => sendNow("evening")}>
              {busy === "evening" && <Loader2 className="animate-spin" aria-hidden="true" />} Send the 8pm one now
            </button>
            <button type="button" className="btn btn-secondary rounded-pill" disabled={!!busy} onClick={() => sendNow("weekly")}>
              {busy === "weekly" && <Loader2 className="animate-spin" aria-hidden="true" />} Send Sunday&apos;s now
            </button>
            {!real && (
              <button type="button" className="btn btn-secondary rounded-pill" disabled={!!busy} onClick={() => sendNow("morning")}>
                {busy === "morning" && <Loader2 className="animate-spin" aria-hidden="true" />} Send the 7am brief now
              </button>
            )}
            {!real && (
              <button type="button" className="btn btn-secondary rounded-pill" disabled={!!busy} onClick={() => sendNow("midday")}>
                {busy === "midday" && <Loader2 className="animate-spin" aria-hidden="true" />} Send the 1pm check-in now
              </button>
            )}
            {!real && (
              <button type="button" className="btn btn-secondary rounded-pill" disabled={!!busy} onClick={() => sendNow("waiting")}>
                {busy === "waiting" && <Loader2 className="animate-spin" aria-hidden="true" />} Send the assistant&apos;s nudge now
              </button>
            )}
            {!real && (
              <button type="button" className="btn btn-secondary rounded-pill" disabled={!!busy} onClick={() => sendNow("tomorrow")}>
                {busy === "tomorrow" && <Loader2 className="animate-spin" aria-hidden="true" />} Send tomorrow&apos;s reminder now
              </button>
            )}
          </div>
          {!vapidKey && <p className="text-caption text-ink-muted">Demo: &quot;Send now&quot; works on this phone. The 7am, 1pm, 6pm, 8pm and Sunday alerts go out on their own once the push keys are set (docs/LAUNCH.md).</p>}
        </>
      ) : state === "blocked" ? (
        <p className="text-body">Notifications are blocked for Tikka on this phone. Turn them on in your browser&apos;s site settings, then come back.</p>
      ) : state === "unsupported" ? (
        <p className="text-body">This browser can&apos;t show alerts. On iPhone, tap Share, then Add to Home Screen, and open Tikka from there.</p>
      ) : (
        <button type="button" className="btn btn-lg w-full rounded-pill" disabled={state === "checking" || !!busy} onClick={turnOn}>
          {busy === "on" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Bell aria-hidden="true" />} Turn on alerts on this phone
        </button>
      )}
      {note && (
        <p role="status" className="text-caption text-ink-muted">
          {note}
        </p>
      )}
    </div>
  );
}
