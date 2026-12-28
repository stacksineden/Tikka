import { Clock } from "lucide-react";
import Link from "next/link";

/** The plan has ended and the gallery's files will be deleted: when, and the two ways to keep them. On Today and in the gallery. */
export function FilesEndNotice({ on, days, link = false }: { on: string; days: number; link?: boolean }) {
  return (
    <section className={`grid gap-3 rounded-card border p-4 ${days <= 7 ? "border-danger bg-danger-soft" : "border-line bg-gold-soft"}`} aria-label="Your files">
      <p className="text-body flex items-start gap-3">
        <Clock size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          <b>{days <= 0 ? "Your files are being deleted today." : days === 1 ? "Your files will be deleted tomorrow." : `Your files will be deleted on ${on}.`}</b> Your plan has ended. Renew to keep them, or save them to your phone before then.
        </span>
      </p>
      <Link href="/app/plus" className="btn min-h-12 w-full rounded-pill sm:w-fit sm:px-8">
        Renew
      </Link>
      {link && (
        <Link href="/app/gallery" className="text-label inline-flex min-h-11 items-center justify-center text-ink underline underline-offset-4 sm:justify-start">
          Open my gallery
        </Link>
      )}
    </section>
  );
}
