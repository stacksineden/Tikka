import { ShieldCheck } from "lucide-react";
import Link from "next/link";

// Tells the owner what their approved ID check gives them: the seal on their business page reads
// "ID checked by Tikka", and customers see it before they book and pay (businesses.id_checked).
// On Get paid and Your page, only once Tikka admin approved the ID.
export function IdCheckedNote({ slug, link = true }: { slug: string; link?: boolean }) {
  return (
    <section className="flex items-start gap-3 rounded-card border border-line bg-surface-raised p-4 sm:p-5">
      <ShieldCheck size={22} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-title text-[17px]">Your ID is checked</p>
        <p className="text-body mt-1 text-ink-muted">
          Your page shows <b className="text-ink">ID checked by Tikka</b>. Customers see it before they book and pay you.
        </p>
        {link && (
          <Link href={`/${slug}`} target="_blank" className="text-body mt-2 inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
            See it on your page
          </Link>
        )}
      </div>
    </section>
  );
}
