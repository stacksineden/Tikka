"use client";

import { ChevronDown, ChevronRight, ListChecks, MessageCircle, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { markJobAction } from "@/app/app/jobs-actions";
import type { Job } from "@/lib/jobs";
import { waLink } from "@/lib/leads";
import { MemorySheet } from "@/components/birthdays/MemorySheet";
import { SparkButton } from "@/components/spark/SparkButton";
import { openSpark } from "@/components/spark/SparkPanel";

// Things to do (lib/jobs.ts): Today's one list, most pressing first. Made for owners who aren't
// tech-savvy: one button per job ("Send" opens their WhatsApp with the message written, and the job
// leaves the list), three jobs at first, and everything else (changing the message, "Already done")
// behind a tap on the job. Undo brings a job back. Owners only.
// Free shows the 3 most pressing jobs of the day; every job is Tikka Plus (docs/PLUS_PHASES.md).

const SHOWN = 3;
const MAX_MESSAGE = 700;

export function ThingsToDo({ jobs, spark = false, plus = true, assistant = "Spark" }: { jobs: Job[]; spark?: boolean; plus?: boolean; assistant?: string }) {
  const [gone, setGone] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [undo, setUndo] = useState<{ job: Job; skipped: boolean } | null>(null);
  const [, start] = useTransition();
  if (jobs.length === 0) return null;
  // Free: today's 3 most pressing; the rest wait behind Tikka Plus.
  // People who didn't finish booking are free for everyone, on top of those 3.
  const paid = jobs.filter((j) => !j.free).slice(0, SHOWN);
  const mine = plus ? jobs : jobs.filter((j) => j.free || paid.includes(j));
  const locked = jobs.length - mine.length;
  const list = mine.filter((j) => !gone.includes(j.id));

  const record = (job: Job, skipped: boolean) => {
    if (!job.mark) return;
    setGone((g) => [...g, job.id]);
    setUndo({ job, skipped });
    start(async () => {
      const res = await markJobAction({ ...job.mark!, phone: job.phone, skipped });
      if (!res.ok) setGone((g) => g.filter((id) => id !== job.id));
    });
  };
  const back = () => {
    if (!undo) return;
    const job = undo.job;
    setUndo(null);
    setGone((g) => g.filter((id) => id !== job.id));
    start(async () => {
      await markJobAction({ ...job.mark!, phone: job.phone, undo: true });
    });
  };

  const shown = all ? list : list.slice(0, SHOWN);
  const more = list.length - shown.length;
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="todo-h">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
          <ListChecks size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="todo-h" className="text-[17px] leading-snug font-bold">
            {list.length === 0 ? "All done for now" : list.length === 1 ? "1 thing to do" : `${list.length} things to do`}
          </h2>
          <p className="text-caption text-ink-muted">{list.length === 0 ? "Nice work. New ones show up here." : "Tap Send. WhatsApp opens with the message written for you."}</p>
        </div>
      </div>
      {/* Spark (lib/spark.ts): with Tikka Plus, "{name} found these" and Ask {name} (the assistant's own name); without, one line. */}
      {spark ? (
        <div className="flex items-center gap-3 rounded-md bg-brand-soft px-3 py-2.5">
          <Sparkles size={18} className="shrink-0 text-brand" aria-hidden="true" />
          <p className="text-caption min-w-0 flex-1 text-ink">
            <b>{assistant} found these</b> and wrote the messages, and can fill your empty times too.
          </p>
          <SparkButton kind="inline" ask="Fill my empty slots" name={assistant} />
        </div>
      ) : (
      <p className="text-caption flex items-start gap-2 rounded-md bg-surface-sunken px-3 py-2 text-ink-muted">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        <span>
          <b className="text-ink">{assistant}, your assistant in Tikka Plus</b>, finds every job each day and writes the messages.
        </span>
      </p>
      )}
      {undo && (
        <p role="status" className="text-body flex min-h-11 items-center justify-between gap-3 rounded-md bg-success-soft px-3 text-success">
          <span className="min-w-0 truncate">{undo.skipped ? "Taken off your list." : "Done."}</span>
          <button type="button" onClick={back} className="text-label min-h-11 shrink-0 px-2 underline underline-offset-4">
            Undo
          </button>
        </p>
      )}
      {shown.length > 0 && (
        <ul className="grid gap-2">
          {shown.map((j) => (
            <Row key={j.id} job={j} onSent={() => record(j, false)} onDone={() => record(j, true)} />
          ))}
        </ul>
      )}
      {(more > 0 || all) && list.length > SHOWN && (
        <button type="button" onClick={() => setAll((x) => !x)} className="btn btn-secondary min-h-12 rounded-pill">
          {all ? "Show less" : `See ${more} more`}
        </button>
      )}
      {locked > 0 && (
        <Link href="/app/plus" className="flex min-h-14 items-center gap-3 rounded-md border border-line bg-brand-soft px-3 py-2.5">
          <Sparkles size={18} className="shrink-0 text-brand" aria-hidden="true" />
          <span className="text-body min-w-0 flex-1">
            <b>{assistant} found {locked === 1 ? "1 more job" : `${locked} more jobs`} for you today.</b> See them all, with the messages written, on Tikka Plus.
          </span>
          <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function Row({ job, onSent, onDone }: { job: Job; onSent: () => void; onDone: () => void }) {
  const [text, setText] = useState(job.message ?? "");
  const [open, setOpen] = useState(false);
  const href = job.phone && job.message && text.trim() ? waLink(job.phone, text.trim()) : null;
  // Only jobs with something more to show open up: a message to read or change, or "Already done".
  const opens = !!job.message || !!job.mark;
  const main = job.memory ? (
    <button type="button" onClick={() => setOpen(true)} className="btn min-h-12 shrink-0 rounded-pill px-5">
      <MessageCircle aria-hidden="true" /> {job.action}
    </button>
  ) : href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onSent} className="btn min-h-12 shrink-0 rounded-pill px-5">
      <MessageCircle aria-hidden="true" /> {job.action}
    </a>
  ) : job.href ? (
    <Link href={job.href} onClick={job.mark ? onSent : undefined} className="btn min-h-12 shrink-0 rounded-pill px-5">
      {job.action} <ChevronRight aria-hidden="true" />
    </Link>
  ) : job.ask ? (
    // The job stays until it's all set up, or "Already done".
    <button type="button" onClick={() => openSpark(job.ask)} className="btn min-h-12 shrink-0 rounded-pill px-5">
      <Sparkles aria-hidden="true" /> {job.action}
    </button>
  ) : null;
  return (
    <li className="grid gap-3 rounded-md bg-surface-sunken p-3">
      <div className="flex items-center gap-3">
        {opens ? (
          <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={job.memory ? undefined : open} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left">
            <span className="min-w-0 flex-1">
              <b className="block text-body font-semibold">{job.title}</b>
              <span className="text-caption block text-ink-muted">{job.detail}</span>
            </span>
            <ChevronDown size={18} className={`shrink-0 text-ink-muted transition-transform ${open && !job.memory ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        ) : (
          <span className="min-w-0 flex-1">
            <b className="block text-body font-semibold">{job.title}</b>
            <span className="text-caption block text-ink-muted">{job.detail}</span>
          </span>
        )}
        {main}
      </div>
      {open && job.memory && job.phone && <MemorySheet name={job.name ?? "Client"} phone={job.phone} memory={job.memory} plain={job.message ?? ""} skip="Already done, take it off" onSent={onSent} onSkip={onDone} onClose={() => setOpen(false)} />}
      {open && !job.memory && (
        <div className="grid gap-2 border-t border-line pt-3">
          {job.message && (
            <>
              <label htmlFor={`job-${job.id}`} className="text-label">
                The message (change anything you like)
              </label>
              <textarea
                id={`job-${job.id}`}
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX_MESSAGE))}
                rows={Math.min(8, Math.max(3, Math.ceil(text.length / 36)))}
                className="text-body w-full resize-y rounded-md border border-line bg-surface p-3"
              />
              {text !== job.message && (
                <button type="button" className="text-label min-h-11 justify-self-start px-1 text-brand" onClick={() => setText(job.message ?? "")}>
                  Use our message again
                </button>
              )}
            </>
          )}
          {job.mark && (
            <button type="button" onClick={onDone} className="btn btn-secondary min-h-12 rounded-pill">
              Already done, take it off
            </button>
          )}
        </div>
      )}
    </li>
  );
}
