import "@/components/business/site.css";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BirthdayForm } from "@/components/birthdays/BirthdayForm";
import { bizSerif } from "@/components/business/fonts";
import { LoadingGrid } from "@/components/ui/Loading";
import { giftWords } from "@/lib/birthdays";
import { birthdayPage } from "@/lib/birthdays-data";
import { redirectIfMoved } from "@/lib/moved";

// A business's birthday link (lib/birthdays.ts), for its WhatsApp status and its customers. It never
// says whether a number is already a customer. Never indexed.

export async function generateMetadata({ params }: PageProps<"/[slug]/birthday">): Promise<Metadata> {
  const x = await birthdayPage((await params).slug);
  const robots = { index: false, follow: false };
  if (!x?.gift) return { title: "Birthdays", robots };
  const title = `When's your birthday? · ${x.business.name}`;
  const description = `Add your birthday and get ${giftWords(x.gift.reward)}.`;
  return { title: { absolute: title }, description, openGraph: { title, description, type: "website" }, robots };
}

async function Birthday({ params }: { params: PageProps<"/[slug]/birthday">["params"] }) {
  const { slug } = await params;
  const x = await birthdayPage(slug);
  if (!x) {
    await redirectIfMoved(slug, (to) => `/${to}/birthday`);
    notFound();
  }
  const { business: b, gift } = x;
  return (
    <div className={`${bizSerif.variable} mx-auto grid max-w-md gap-5 px-4 pb-16 pt-6`} style={{ "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties}>
      <Link href={`/${b.slug}`} className="text-label inline-flex min-h-11 items-center text-ink-muted">
        ← {b.name}
      </Link>
      <section className="overflow-hidden rounded-card border border-line bg-surface-raised shadow-raised">
        <div className="px-5 pb-6 pt-6" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <h1 className="biz-serif text-[32px] leading-tight tracking-[-0.01em]">When&apos;s your birthday?</h1>
          {gift && <p className="mt-2 text-[18px] leading-snug">Add it and get {giftWords(gift.reward)}.</p>}
        </div>
        <div className="px-5 py-5">
          {gift ? (
            <BirthdayForm slug={b.slug} business={b.name} />
          ) : (
            <p className="text-body">This isn&apos;t open right now. You can still book with {b.name} on their page.</p>
          )}
        </div>
      </section>
    </div>
  );
}

export default function Page(props: PageProps<"/[slug]/birthday">) {
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-md px-4 py-8" />}>
        <Birthday params={props.params} />
      </Suspense>
    </main>
  );
}
