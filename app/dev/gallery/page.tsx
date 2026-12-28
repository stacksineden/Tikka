import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Toasts } from "@/components/ui/Toast";
import { DevGallery } from "./DevGallery";

// The gallery with made-up clients (development only): ?view=empty|two|full|client|sent-client|ended|ended-soon|ended-client.

const PICS = ["glow", "imole", "glow-service"].map((n) => `/dev/hero/src/${n}.webp`);

async function Page({ searchParams }: { searchParams: PageProps<"/dev/gallery">["searchParams"] }) {
  if (process.env.NODE_ENV !== "development") notFound();
  await connection();
  const { view } = await searchParams;
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 px-4 pt-4 pb-10 sm:px-6">
      <Toasts />
      <DevGallery view={String(view ?? "")} now={new Date().toISOString()} pics={PICS} />
    </div>
  );
}

export default function DevGalleryPage(props: PageProps<"/dev/gallery">) {
  return (
    <Suspense>
      <Page {...props} />
    </Suspense>
  );
}
