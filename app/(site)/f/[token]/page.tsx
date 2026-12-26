import "@/components/business/site.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ClientFilesPage } from "@/components/files/ClientFilesPage";
import { LoadingGrid } from "@/components/ui/Loading";
import { filesCalled } from "@/lib/client-files";
import { getClientPage } from "@/lib/client-files-data";
import { getBusinessBySlug } from "@/lib/data";
import { hasPlus } from "@/lib/plus";

// The photos and videos a business finished for one customer (docs/FILE_DELIVERY.md), from the link it
// sent. Private: never indexed, never their number, and nothing left on it after the last day.

export async function generateMetadata({ params }: PageProps<"/f/[token]">): Promise<Metadata> {
  const robots = { index: false, follow: false };
  const d = await getClientPage((await params).token);
  const b = d && (await getBusinessBySlug(d.slug))?.business;
  if (!d || !b) return { title: "Your files", robots };
  // The preview in WhatsApp: words only, never a picture of them.
  const title = d.live ? `Your ${filesCalled(d.files)} from ${b.name}` : `From ${b.name}`;
  return { title: { absolute: title }, description: "Open to see and download them.", openGraph: { title, description: "Open to see and download them.", type: "website" }, robots, referrer: "no-referrer" };
}

async function Files({ params }: { params: PageProps<"/f/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const d = await getClientPage(token);
  const b = d && (await getBusinessBySlug(d.slug))?.business;
  if (!d || !b) notFound();
  return <ClientFilesPage token={token} page={d} now={new Date().toISOString()} from={{ name: b.name, slug: b.slug, color: b.brandColor, onColor: b.onBrandColor, made: !hasPlus(b) }} />;
}

export default function Page(props: PageProps<"/f/[token]">) {
  return (
    <div data-theme="light" className="min-h-dvh bg-surface-raised text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-lg px-4 py-8" />}>
        <Files params={props.params} />
      </Suspense>
    </div>
  );
}
