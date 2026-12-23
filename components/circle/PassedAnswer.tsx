"use client";

// Yes or no to a job being passed on (lib/pass-job.ts). A yes asks where the customer can see their work,
// unless their Tikka page shows it, and where they work when the customer comes to them.

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { linkLabel } from "@/lib/pass-job";

const PROBLEM: Record<string, string> = {
  bad_link: "Type your Instagram name, like @adaglam, or a link.",
  bad_area: "Say where you work, like Yaba, Lagos.",
  off: "This job isn't available any more.",
  cancelled: "This job isn't available any more.",
  refused: "The customer chose to stay where they booked.",
  moved: "It's already your job. Message the business.",
  slow_down: "Too many taps. Wait a little and try again.",
};

export function PassedAnswer({ token, answer, link, area, askLink, askArea }: { token: string; answer?: "in" | "out"; link?: string; area?: string; askLink: boolean; askArea: boolean }) {
  const router = useRouter();
  const [saying, setSaying] = useState(false);
  const [work, setWork] = useState(link ? linkLabel(link) : "");
  const [where, setWhere] = useState(area ?? "");
  const [busy, setBusy] = useState<"in" | "out" | null>(null);
  const [error, setError] = useState("");
  async function say(yes: boolean) {
    setBusy(yes ? "in" : "out");
    setError("");
    try {
      const res = await fetch("/api/job/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, in: yes, link: work, area: where }) });
      const data = (await res.json()) as { ok: boolean; reason?: string };
      if (data.ok) {
        setSaying(false);
        router.refresh();
      } else setError(PROBLEM[data.reason ?? ""] ?? "That didn't work. Try again.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    }
    setBusy(null);
  }
  const main = "biz-btn min-h-[52px] w-full text-[17px]";
  const brand = { background: "var(--biz)", color: "var(--on-biz)" };
  const problem = error && (
    <p role="alert" className="text-caption text-danger">
      {error}
    </p>
  );
  if (saying)
    return (
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void say(true);
        }}
      >
        <label className="grid gap-1.5">
          <span className="text-label">Where can the customer see your work?</span>
          <input className="input h-12" value={work} onChange={(e) => (setWork(e.target.value.slice(0, 190)), setError(""))} autoCapitalize="none" autoCorrect="off" autoComplete="off" placeholder="Your Instagram, e.g. @adaglam" />
        </label>
        {askArea && (
          <label className="grid gap-1.5">
            <span className="text-label">Where do you work?</span>
            <input className="input h-12" value={where} onChange={(e) => (setWhere(e.target.value.slice(0, 60)), setError(""))} autoComplete="off" placeholder="e.g. Yaba, Lagos" />
            <span className="text-caption text-ink-muted">Just the area. You send the address after they agree.</span>
          </label>
        )}
        <button type="submit" disabled={!!busy} className={main} style={brand}>
          {busy === "in" && <Loader2 className="animate-spin" aria-hidden="true" />} I&apos;ll take it
        </button>
        <p className="text-caption text-ink-muted">If they agree, you get each other&apos;s numbers.</p>
        {problem}
      </form>
    );
  return (
    <div className="grid gap-2">
      {answer !== "in" && (
        <button type="button" disabled={!!busy} onClick={() => (askLink || askArea ? setSaying(true) : say(true))} className={main} style={brand}>
          {busy === "in" && <Loader2 className="animate-spin" aria-hidden="true" />} {answer === "out" ? "I can take it after all" : "I'll take it"}
        </button>
      )}
      {answer !== "out" && (
        <button type="button" disabled={!!busy} onClick={() => say(false)} className={answer === "in" ? "text-label min-h-11 justify-self-center px-3 text-ink-muted underline underline-offset-4" : "biz-btn min-h-12 w-full border border-line-strong"}>
          {busy === "out" && <Loader2 className="animate-spin" aria-hidden="true" />} {answer === "in" ? "I can't take it any more" : "I can't take it"}
        </button>
      )}
      {problem}
    </div>
  );
}
