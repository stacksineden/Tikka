"use client";

// One setup job in Spark's chat (lib/spark-setup.ts): pick or change the answer, Save, then the next
// one. "Not now" rests it for 2 weeks.
import { ArrowRight, Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { sparkSetupAction } from "@/app/app/spark-setup-actions";
import { dayChoices, daysWords, SETUP_ASK, type SetupJob, type SetupValue } from "@/lib/spark-setup";

export function SetupCard({ job, onAsk }: { job: SetupJob; onAsk: (q: string) => void }) {
  const [text, setText] = useState(job.text ?? "");
  const [days, setDays] = useState(job.days);
  const [photoId, setPhotoId] = useState<string>();
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ text: string; left: number }>();
  const [moved, setMoved] = useState(false);
  const [pending, start] = useTransition();

  const send = (value: SetupValue | null) =>
    start(async () => {
      setError("");
      const r = await sparkSetupAction(job.id, value).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
      if (r.ok) setDone({ text: r.done, left: r.left });
      else setError(r.error);
    });

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-card border-2 border-brand/40 bg-surface-raised p-4">
      <div>
        <h3 className="text-[17px] leading-snug font-bold">{job.title}</h3>
        {!done && <p className="text-caption mt-1 text-ink-muted">{job.why}</p>}
      </div>
      {done ? (
        <>
          <p role="status" className="text-body rounded-md bg-success-soft px-3 py-2.5 text-success">
            {done.text}
          </p>
          {done.left > 0 && !moved && (
            <button type="button" className="btn btn-secondary min-h-12 rounded-pill"
              onClick={() => {
                setMoved(true);
                onAsk(SETUP_ASK);
              }}
            >
              Next one <ArrowRight size={18} aria-hidden="true" />
            </button>
          )}
        </>
      ) : (
        <>
          {job.photos && (
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Your work">
              {job.photos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={photoId === p.id}
                  aria-label={`Photo ${i + 1}`}
                  onClick={() => setPhotoId(p.id)}
                  className={`relative aspect-square overflow-hidden rounded-md border-[3px] ${photoId === p.id ? "border-brand" : "border-transparent"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.thumbUrl} alt="" loading="lazy" className="size-full object-cover" />
                  {photoId === p.id && (
                    <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-pill bg-brand text-on-brand">
                      <Check size={15} aria-hidden="true" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {job.days !== undefined && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="How long">
              {dayChoices(job.days).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={days === d}
                  onClick={() => setDays(d)}
                  className={`text-label inline-flex min-h-11 items-center rounded-pill border px-4 ${days === d ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface"}`}
                >
                  {daysWords(d)}
                </button>
              ))}
            </div>
          )}
          {job.text !== undefined && (
            <textarea
              aria-label={job.title}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={job.max}
              rows={job.kind === "offer" ? 2 : Math.min(9, Math.max(4, text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 36)), 0)))}
              className="w-full resize-y rounded-md border border-line-strong bg-surface p-3 text-[16px] leading-[22px]"
            />
          )}
          <div className="grid grid-cols-[1.4fr_1fr] gap-2">
            {job.href ? (
              <Link href={job.href} onClick={(e) => e.currentTarget.closest("dialog")?.close()} className="btn min-h-12 rounded-pill">
                Add photos
              </Link>
            ) : (
              <button
                type="button"
                className="btn min-h-12 rounded-pill"
                disabled={pending || (job.kind === "photo" && !photoId)}
                onClick={() => send(job.kind === "photo" ? { photoId } : job.kind === "rebook" ? { days } : { text })}
              >
                {pending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />} Save
              </button>
            )}
            <button type="button" className="btn btn-secondary min-h-12 rounded-pill" disabled={pending} onClick={() => send(null)}>
              Not now
            </button>
          </div>
          {error && (
            <p role="alert" className="text-caption rounded-md bg-danger-soft px-3 py-2 text-danger">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
