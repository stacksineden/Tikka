"use client";

// Spark (lib/spark.ts): one chat for the owner, reachable from every dashboard screen (the Spark
// buttons send "tikka:spark"). A sheet on phones, a panel on the right on wide screens. Every message
// opens the owner's own WhatsApp; every change is a card to approve, saved by sparkApproveAction().
// Without Tikka Plus it shows what Spark would do. The example card ("This month with Spark") is
// development only (SPARK_PREVIEW).
import {
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  MessageCircle,
  Pencil,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { sparkApproveAction, sparkAskAction, sparkNameAction, sparkRemoveReplyAction, sparkSaveReplyAction, sparkStartAction } from "@/app/app/spark-actions";
import { DEFAULT_ASSISTANT, NAME_IDEAS, NAME_MAX } from "@/lib/assistant-name";
import { SPARK_PREVIEW } from "@/lib/features";
import { SetupCard } from "./SetupCard";
import type { SparkCard, SparkReply, SparkRow } from "@/lib/spark";

type Turn =
  { from: "owner"; text: string } | { from: "spark"; reply: SparkReply };

export const SPARK_EVENT = "tikka:spark";
/** This phone has seen the "give me a name" card (named, or kept Spark). */
const NAMED_KEY = "tikka.spark.named";

/** Opens Spark from anywhere, optionally asking something straight away. */
export function openSpark(ask?: string) {
  window.dispatchEvent(new CustomEvent(SPARK_EVENT, { detail: { ask } }));
}

function waHref(phone: string | undefined, text: string): string {
  const d = (phone ?? "").replace(/\D/g, "");
  const intl =
    d.length < 10
      ? ""
      : d.startsWith("234")
        ? d
        : d.startsWith("0")
          ? "234" + d.slice(1)
          : "234" + d;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

/** The typing bubble stays a moment even when the answer is quick, so it reads like someone texting back. */
const typingPause = () => new Promise((r) => setTimeout(r, 700));

/** "…is typing", like WhatsApp: three dots in a bubble while the assistant answers. */
function Typing({ name }: { name: string }) {
  return (
    <div className="flex items-end gap-2.5" role="status" aria-live="polite">
      <span className="grid size-7 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
        <Sparkles size={14} aria-hidden="true" />
      </span>
      <span className="sr-only">{name} is typing</span>
      <span className="spark-typing inline-flex items-center gap-1 rounded-[18px] rounded-bl-md bg-surface-raised px-4 py-3.5" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

// A sheet on phones (dialog.sheet in globals.css), a panel on the right from the lg width up.
const PANEL_CSS = `@media (min-width:64rem){dialog.sheet.spark-panel{inset:0 0 0 auto;height:100dvh}dialog.sheet.spark-panel[open]>div{animation:spark-in 240ms var(--ease-out)}}
@keyframes spark-in{from{transform:translateX(100%)}to{transform:none}}
@media (prefers-reduced-motion:reduce){dialog.sheet.spark-panel[open]>div{animation:none}}
.spark-typing i{display:block;width:8px;height:8px;border-radius:999px;background:var(--ink-muted);opacity:.4;animation:spark-dot 1.2s infinite ease-in-out}
.spark-typing i:nth-child(2){animation-delay:.15s}.spark-typing i:nth-child(3){animation-delay:.3s}
@keyframes spark-dot{0%,60%,100%{transform:translateY(0);opacity:.4}30%{transform:translateY(-4px);opacity:1}}
@media (prefers-reduced-motion:reduce){.spark-typing i{animation:spark-fade 1.2s infinite ease-in-out;transform:none}}
@keyframes spark-fade{0%,100%{opacity:.35}50%{opacity:.9}}`;

export function SparkPanel({ name: given = DEFAULT_ASSISTANT }: { name?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  // A name just given here shows at once; the page's own (from the server) wins as soon as it changes.
  const [renamed, setName] = useState<{ to: string; was: string } | null>(null);
  const name = renamed && renamed.was === given ? renamed.to : given;
  const router = useRouter();
  const [naming, setNaming] = useState(false);
  const [askName, setAskName] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [replying, setReplying] = useState(false);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  const ask = (q: string) => {
    const question = q.trim();
    if (!question || pending) return;
    const wasReplying = replying;
    const before = turns.at(-1);
    const asked = before?.from === "spark" ? before.reply.asked : undefined;
    setTurns((t) => [...t, { from: "owner", text: question }]);
    setText("");
    setFailed(false);
    start(async () => {
      const [r] = await Promise.all([sparkAskAction(question, wasReplying, asked).catch(() => null), typingPause()]);
      if (!r) return setFailed(true);
      setReplying(/^reply for me/i.test(question) && !wasReplying);
      setTurns((t) => [...t, { from: "spark", reply: r }]);
    });
  };

  // The dashboard is often left open for days (the app on a phone, a tab): coming back to it brings in
  // what changed elsewhere, like a new name for the assistant.
  useEffect(() => {
    let left = 0;
    const onSwitch = () => {
      if (document.visibilityState === "hidden") left = Date.now();
      else if (left && Date.now() - left > 60_000) router.refresh();
    };
    document.addEventListener("visibilitychange", onSwitch);
    return () => document.removeEventListener("visibilitychange", onSwitch);
  }, [router]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen(true);
      // Ask once for a name, the first time an unnamed assistant opens on this phone.
      if (name === DEFAULT_ASSISTANT && !localStorage.getItem(NAMED_KEY)) setAskName(true);
      const q = (e as CustomEvent<{ ask?: string }>).detail?.ask;
      // Opened with a question: straight to its answer, no greeting first.
      if (q) ask(q);
    };
    window.addEventListener(SPARK_EVENT, onOpen);
    return () => window.removeEventListener(SPARK_EVENT, onOpen);
  });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    if (open && turns.length === 0 && !pending && !failed) {
      start(async () => {
        const [r] = await Promise.all([sparkStartAction().catch(() => null), typingPause()]);
        if (r) setTurns([{ from: "spark", reply: r }]);
        else setFailed(true);
      });
    }
  }, [open, turns.length, pending, failed]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, pending]);

  const last = turns[turns.length - 1];
  const chips = last?.from === "spark" ? last.reply.next : [];

  return (
    <>
      <style href="spark-panel" precedence="default">
        {PANEL_CSS}
      </style>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
        aria-label={name}
        className="sheet spark-panel m-0 h-[92dvh] max-h-none w-full max-w-none bg-transparent p-0 lg:w-[440px]"
      >
        <div className="flex h-full flex-col overflow-hidden rounded-t-[24px] bg-surface text-ink lg:rounded-none lg:border-l lg:border-line">
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand text-on-brand">
              <Sparkles size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-1 text-[17px] leading-tight font-bold">
                <span className="truncate">{name}</span>
                <button
                  type="button"
                  onClick={() => setNaming((v) => !v)}
                  className="grid size-9 shrink-0 place-items-center rounded-pill text-ink-muted"
                  aria-label={`Change ${name}'s name`}
                  aria-expanded={naming}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
              </h2>
              <p className="text-caption text-ink-muted">
                Your assistant in Tikka Plus. Nothing goes out without your tap.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="grid size-11 shrink-0 place-items-center rounded-pill bg-surface-sunken text-ink-muted"
              aria-label={`Close ${name}`}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="grid gap-4">
              {(naming || askName) && (
                <NameCard
                  name={name}
                  first={askName && !naming}
                  onDone={(n) => {
                    localStorage.setItem(NAMED_KEY, "1");
                    if (n) setName({ to: n, was: given });
                    setNaming(false);
                    setAskName(false);
                  }}
                />
              )}
              {SPARK_PREVIEW && <MonthCard />}
              {turns.map((t, i) =>
                t.from === "owner" ? (
                  <p
                    key={i}
                    className="text-body max-w-[85%] justify-self-end rounded-[18px] rounded-br-md bg-brand px-4 py-2.5 whitespace-pre-line text-on-brand"
                  >
                    {t.text}
                  </p>
                ) : (
                  <SparkTurn key={i} reply={t.reply} onAsk={ask} />
                ),
              )}
              {pending && <Typing name={name} />}
              {failed && (
                <p
                  role="alert"
                  className="text-body rounded-md bg-danger-soft px-4 py-3 text-danger"
                >
                  {name} couldn&apos;t answer just now. Try again.
                </p>
              )}
              <div ref={end} />
            </div>
          </div>

          <div className="border-t border-line bg-surface-raised px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
            {chips.length > 0 && !pending && (
              <div className="-mx-4 mb-2.5 flex gap-2 overflow-x-auto px-4 pb-1">
                {chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => ask(c)}
                    className="text-label inline-flex min-h-11 shrink-0 items-center rounded-pill border border-line-strong bg-surface px-4"
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                ask(text);
              }}
            >
              <label htmlFor="spark-ask" className="sr-only">
                {replying ? "Paste the customer's message" : `Ask ${name}`}
              </label>
              <textarea
                id="spark-ask"
                rows={replying ? 3 : 1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !replying) {
                    e.preventDefault();
                    ask(text);
                  }
                }}
                placeholder={
                  replying
                    ? "Paste their message here…"
                    : name.length > 10
                      ? `Ask ${name}…`
                      : `Ask ${name}, or say what to do…`
                }
                className="min-h-12 flex-1 resize-none rounded-md border border-line-strong bg-surface px-4 py-3 text-[16px] leading-[22px]"
              />
              <button
                type="submit"
                disabled={!text.trim() || pending}
                className="btn grid size-12 shrink-0 place-items-center rounded-pill p-0"
                aria-label={`Send to ${name}`}
              >
                <ArrowUp size={20} aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </dialog>
    </>
  );
}

/** What Spark did this month, in naira. An example until Spark tags its bookings. Also on the Tikka Plus page. */
export function MonthCard() {
  return (
    <section
      className="grid gap-2 rounded-card border border-line bg-surface-raised p-4"
      aria-labelledby="spark-month"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="spark-month" className="text-label">
          This month with Spark
        </h3>
        <span className="text-caption text-ink-muted">Example</span>
      </div>
      <b className="font-mono text-[28px] leading-none">₦92,000</b>
      <ul className="text-caption grid gap-0.5 text-ink-muted">
        <li>Filled 6 empty slots · ₦72,000</li>
        <li>Chased ₦20,000 owed, paid</li>
        <li>Answered 14 customer messages for you</li>
      </ul>
      <p className="text-caption text-ink-muted">
        The real numbers show here once Spark is on.
      </p>
    </section>
  );
}

function SparkTurn({ reply, onAsk }: { reply: SparkReply; onAsk: (q: string) => void }) {
  return (
    <div className="grid gap-3">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
          <Sparkles size={14} aria-hidden="true" />
        </span>
        <p className="text-body min-w-0 flex-1 whitespace-pre-line">
          {reply.text}
        </p>
      </div>
      {reply.cards.map((c, i) => (
        <Card key={i} c={c} onAsk={onAsk} />
      ))}
    </div>
  );
}

function Card({ c, onAsk }: { c: SparkCard; onAsk: (q: string) => void }) {
  switch (c.kind) {
    case "people":
      return (
        <section className="grid gap-2 rounded-card border border-line bg-surface-raised p-3">
          <h3 className="text-label px-1">{c.title}</h3>
          {c.rows.map((r) => (
            <PersonRow key={r.name + r.detail} r={r} action={c.action} />
          ))}
        </section>
      );
    case "gap":
      return (
        <section className="grid gap-2 rounded-card border border-line bg-surface-raised p-3">
          <div className="px-1">
            <h3 className="text-[17px] font-bold">{c.title}</h3>
            <p className="text-caption text-ink-muted">{c.detail}</p>
          </div>
          {c.rows.map((r) => (
            <PersonRow key={r.name} r={r} action="Send" />
          ))}
          <StatusIdea text={c.status} />
        </section>
      );
    case "day":
      // One size of text, like the chat's own: when, who, what, and what's left, top to bottom.
      return (
        <section className="rounded-card border border-line bg-surface-raised px-4 pt-3">
          <h3 className="text-body font-bold">{c.title}</h3>
          <ul className="divide-y divide-line">
            {c.rows.map((r, i) => (
              <li key={i} className="text-body flex gap-3 py-3">
                <span className="w-[4.25rem] shrink-0 font-bold">{r.time}</span>
                <span className="min-w-0 flex-1">
                  <b className="block [overflow-wrap:anywhere]">{r.name}</b>
                  <span className="block text-ink-muted">{r.service}</span>
                  <span className={`block font-semibold ${r.money === "Paid" ? "text-success" : ""}`}>{r.money}</span>
                </span>
              </li>
            ))}
          </ul>
          <Link href={c.open.href} className="text-body -mx-4 flex min-h-12 items-center border-t border-line px-4 font-semibold text-brand">
            {c.open.label}
          </Link>
        </section>
      );
    case "numbers":
      return (
        <section className="grid gap-2 rounded-card border border-line bg-surface-raised p-3">
          <h3 className="text-label px-1">{c.title}</h3>
          <div className="grid grid-cols-2 gap-2">
            {c.items.map((x) => (
              <span
                key={x.label}
                className="rounded-md bg-surface-sunken px-3 py-2.5"
              >
                <b className="block font-mono text-[20px] leading-tight">
                  {x.value}
                </b>
                <span className="text-caption text-ink-muted">{x.label}</span>
              </span>
            ))}
          </div>
          {c.note && (
            <p className="text-caption px-1 text-ink-muted">{c.note}</p>
          )}
          <Link
            href="/app/money"
            className="text-label inline-flex min-h-11 items-center px-1 text-brand"
          >
            Open Money
          </Link>
        </section>
      );
    case "setup":
      return <SetupCard job={c.job} onAsk={onAsk} />;
    case "approve":
      return <ApproveCard c={c} />;
    case "plus":
      return (
        <section className="grid gap-3 rounded-card border-2 border-brand/40 bg-surface-raised p-4">
          <h3 className="text-[17px] font-bold">{c.title}</h3>
          <ul className="text-body grid gap-1.5">
            {c.lines.map((l) => (
              <li key={l} className="flex gap-2">
                <Check size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                <span>{l}</span>
              </li>
            ))}
          </ul>
          <Link href="/app/plus" className="btn min-h-12 rounded-pill">
            See Tikka Plus
          </Link>
        </section>
      );
    case "draft":
      return <DraftCard c={c} />;
  }
}

/** A person with the message Spark wrote: Send opens the owner's WhatsApp with it; the message can be changed first. */
function PersonRow({ r, action }: { r: SparkRow; action: string }) {
  const [msg, setMsg] = useState(r.message ?? "");
  const [show, setShow] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <div
      className={`grid gap-2 rounded-md px-1 py-2 ${sent ? "opacity-60" : ""}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left"
          aria-expanded={show}
        >
          <span className="min-w-0 flex-1">
            <b className="block truncate">{r.name}</b>
            <span className="text-body block text-ink-muted">
              {r.detail}
            </span>
          </span>
          <ChevronDown
            size={18}
            className={`shrink-0 text-ink-muted transition-transform ${show ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
        {sent ? (
          <span className="text-label inline-flex min-h-11 shrink-0 items-center gap-1 px-2 text-success">
            <Check size={16} aria-hidden="true" /> Sent
          </span>
        ) : (
          <a
            href={waHref(r.phone, msg)}
            target="_blank"
            rel="noreferrer"
            onClick={() => setSent(true)}
            className="btn min-h-11 shrink-0 rounded-pill px-4"
          >
            <MessageCircle size={17} aria-hidden="true" /> {action}
          </a>
        )}
      </div>
      {show && (
        <textarea
          aria-label={`Message to ${r.name}`}
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          rows={Math.min(
            10,
            Math.max(
              4,
              msg
                .split("\n")
                .reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 34)), 0),
            ),
          )}
          className="text-body w-full resize-y rounded-md border border-line bg-surface p-3"
        />
      )}
    </div>
  );
}

/** The free time as a WhatsApp status: the words, and the ready-made picture on Your page. */
function StatusIdea({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-2 rounded-md bg-surface-sunken p-3">
      <p className="text-caption font-semibold text-ink-muted">
        Post it on your WhatsApp status too
      </p>
      <p className="text-body">{text}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secondary min-h-11 rounded-pill"
          onClick={() => {
            navigator.clipboard?.writeText(text).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? (
            <Check size={17} aria-hidden="true" />
          ) : (
            <Copy size={17} aria-hidden="true" />
          )}{" "}
          {copied ? "Copied" : "Copy the words"}
        </button>
        <Link
          href="/app/page#share"
          className="text-label inline-flex min-h-11 items-center px-2 text-brand"
        >
          Get the picture
        </Link>
      </div>
    </div>
  );
}

function ApproveCard({ c }: { c: Extract<SparkCard, { kind: "approve" }> }) {
  const [state, setState] = useState<"ask" | "done" | "no">("ask");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const approve = () =>
    start(async () => {
      setError("");
      if (!c.act) return setError("Do this one on Today or Calendar.");
      const r = await sparkApproveAction(c.act).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
      if (r.ok) setState("done");
      else setError(r.error);
    });
  return (
    <section className="grid gap-3 rounded-card border-2 border-brand/40 bg-surface-raised p-4">
      <div>
        <h3 className="text-[17px] font-bold">{c.title}</h3>
        <ul className="text-body mt-1 grid gap-0.5">
          {c.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
      {state === "ask" ? (
        <>
          <div className="grid grid-cols-[1.4fr_1fr] gap-2">
            <button type="button" className="btn min-h-12 rounded-pill" onClick={approve} disabled={pending}>
              {pending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />} {c.approve}
            </button>
            <button type="button" className="btn btn-secondary min-h-12 rounded-pill" onClick={() => setState("no")} disabled={pending}>
              Not that
            </button>
          </div>
          {error && (
            <p role="alert" className="text-caption rounded-md bg-danger-soft px-3 py-2 text-danger">
              {error}
            </p>
          )}
        </>
      ) : state === "done" ? (
        <div className="grid gap-2">
          <p role="status" className="text-body rounded-md bg-success-soft px-3 py-2.5 text-success">
            {c.done}
          </p>
          {c.tell && (
            <a href={waHref(c.tell.phone, c.tell.text)} target="_blank" rel="noreferrer" className="btn btn-secondary min-h-12 rounded-pill">
              <Send size={18} aria-hidden="true" /> Tell them on WhatsApp
            </a>
          )}
        </div>
      ) : (
        <p role="status" className="text-body text-ink-muted">
          OK, nothing changed. Tell me what you meant.
        </p>
      )}
    </section>
  );
}

function DraftCard({ c }: { c: Extract<SparkCard, { kind: "draft" }> }) {
  const [msg, setMsg] = useState(c.text);
  const [copied, setCopied] = useState(false);
  const [id, setId] = useState(c.saved?.id);
  const [note, setNote] = useState("");
  const [gone, setGone] = useState(false);
  const [pending, start] = useTransition();
  if (gone) return <p className="text-caption px-1 text-ink-muted">Removed &ldquo;{c.title}&rdquo;.</p>;
  const save = () =>
    start(async () => {
      setNote("");
      const r = await sparkSaveReplyAction(id ?? null, c.title, msg).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
      if (r.ok) {
        setId(r.id);
        setNote("Saved. It's in your answers now.");
      } else setNote(r.error);
    });
  const remove = () =>
    start(async () => {
      if (!id) return;
      const r = await sparkRemoveReplyAction(id).catch(() => ({ ok: false }));
      if (r.ok) setGone(true);
    });
  const changed = msg.trim() !== c.text.trim();
  return (
    <section className="grid gap-2 rounded-card border border-line bg-surface-raised p-3">
      <h3 className="text-label px-1">{c.title}</h3>
      <textarea
        aria-label={c.title}
        value={msg}
        onChange={(e) => setMsg(e.target.value)}
        rows={Math.min(
          14,
          Math.max(
            5,
            msg
              .split("\n")
              .reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 34)), 0),
          ),
        )}
        className="text-body w-full resize-y rounded-md border border-line bg-surface p-3"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn btn-secondary min-h-12 rounded-pill"
          onClick={() => {
            navigator.clipboard?.writeText(msg).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copied ? "Copied" : "Copy"}
        </button>
        <a href={waHref(c.phone, msg)} target="_blank" rel="noreferrer" className="btn min-h-12 rounded-pill">
          <Send size={18} aria-hidden="true" /> WhatsApp
        </a>
      </div>
      {c.saved && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1">
          {(changed || !id) && (
            <button type="button" onClick={save} disabled={pending} className="text-label min-h-11 text-brand underline underline-offset-4">
              {id ? "Save changes" : "Save my version"}
            </button>
          )}
          {id && (
            <button type="button" onClick={remove} disabled={pending} className="text-label min-h-11 text-ink-muted underline underline-offset-4">
              Remove
            </button>
          )}
          {note && (
            <span role="status" className="text-caption text-ink-muted">
              {note}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

/** Name the assistant: the first time it opens, and from the pencil by its name. */
function NameCard({ name, first, onDone }: { name: string; first: boolean; onDone: (name?: string) => void }) {
  const [text, setText] = useState(name === DEFAULT_ASSISTANT ? "" : name);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = (value: string) =>
    start(async () => {
      setError("");
      const r = await sparkNameAction(value).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
      if (r.ok) onDone(r.name);
      else setError(r.error);
    });
  return (
    <section className="grid gap-3 rounded-card border-2 border-brand/40 bg-surface-raised p-4">
      <div>
        <h3 className="text-[17px] font-bold">{first ? "Give your assistant a name" : `Change ${name}'s name`}</h3>
        <p className="text-body mt-1 text-ink-muted">
          {first ? "I'm Spark, your assistant. Call me anything you like, so I feel like yours." : "Any name you like. It shows everywhere your assistant does."}
        </p>
      </div>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(text);
        }}
      >
        <label htmlFor="spark-name" className="text-label">
          Type a name
        </label>
        <input
          id="spark-name"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={NAME_MAX}
          autoComplete="off"
          placeholder="Any name you like"
          className="min-h-12 rounded-md border border-line-strong bg-surface px-4 text-[16px]"
        />
        <p className="text-caption mt-1 text-ink-muted">Or tap an idea:</p>
        <div className="flex flex-wrap gap-2">
          {NAME_IDEAS.map((n) => (
            <button key={n} type="button" onClick={() => setText(n)} className="text-label inline-flex min-h-11 items-center rounded-pill border border-line-strong bg-surface px-4">
              {n}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-caption rounded-md bg-danger-soft px-3 py-2 text-danger">
            {error}
          </p>
        )}
        <button type="submit" className="btn min-h-12 rounded-pill" disabled={pending || !text.trim()}>
          {pending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />} Save the name
        </button>
        <button
          type="button"
          className="text-label min-h-11 text-ink-muted underline underline-offset-4"
          disabled={pending}
          onClick={() => (name !== DEFAULT_ASSISTANT && !first ? save("") : onDone())}
        >
          {first ? "Keep Spark" : name !== DEFAULT_ASSISTANT ? "Go back to Spark" : "Keep Spark"}
        </button>
      </form>
    </section>
  );
}
