import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PAGE_STYLES } from "@/lib/page";
import { KIND_NAMES, SAMPLE_BUSINESSES, SAMPLE_KINDS } from "@/lib/ready-post-samples";

// DEV ONLY: every ready post (Tikka Plus phase 2 step 3) in every page style, for a makeup artist and
// a photographer, for the founder to judge before the screen is built. Tap one for the full size.
// ?b=makeup|photo&f=status|square

export default function Page({ searchParams }: { searchParams: Promise<{ b?: string; f?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Samples searchParams={searchParams} />
    </Suspense>
  );
}

async function Samples({ searchParams }: { searchParams: Promise<{ b?: string; f?: string }> }) {
  const sp = await searchParams;
  const b = sp.b === "photo" ? "photo" : "makeup";
  const f = sp.f === "square" ? "square" : "status";
  const sample = SAMPLE_BUSINESSES[b];
  const tab = (on: boolean) => `rounded-full px-4 py-2.5 text-label ${on ? "bg-ink text-surface" : "bg-surface-sunken text-ink"}`;
  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 pb-16 pt-6">
      <div className="grid gap-1">
        <h1 className="text-heading">Ready posts: samples</h1>
        <p className="text-body text-ink-muted">
          Four posts in each page style. The photos are stand-ins: a real post uses the business&apos;s own work. Before and after uses one photo twice here (the before faded), only to show the layout. Tap a post to see it full size.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link className={tab(b === "makeup")} href={`?b=makeup&f=${f}`}>Makeup artist</Link>
        <Link className={tab(b === "photo")} href={`?b=photo&f=${f}`}>Photographer</Link>
        <span className="w-4" />
        <Link className={tab(f === "status")} href={`?b=${b}&f=status`}>WhatsApp status</Link>
        <Link className={tab(f === "square")} href={`?b=${b}&f=square`}>Instagram post</Link>
      </div>
      {sample.styles.map((style) => {
        const meta = PAGE_STYLES.find((x) => x.id === style)!;
        return (
          <section key={style} className="grid gap-3">
            <div>
              <h2 className="text-[19px] font-bold">{meta.name}</h2>
              <p className="text-caption text-ink-muted">{meta.line}</p>
            </div>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {SAMPLE_KINDS.map((k) => {
                const q = `b=${b}&s=${style}&k=${k}&f=${f}`;
                return (
                  <li key={k} className="grid gap-1.5">
                    <a href={`/dev/ready-posts/image?${q}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border border-line bg-surface-sunken">
                      {/* eslint-disable-next-line @next/next/no-img-element -- dev samples, drawn on the server */}
                      <img src={`/dev/ready-posts/image?${q}&w=preview`} alt={`${KIND_NAMES[k]}, ${meta.name}`} loading="lazy" className="block w-full" style={{ aspectRatio: f === "square" ? "1" : "9 / 16" }} />
                    </a>
                    <span className="text-caption text-ink-muted">{KIND_NAMES[k]}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
