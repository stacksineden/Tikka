import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ClientGallery } from "@/components/gallery/ClientGallery";
import { FilesEndNotice } from "@/components/gallery/FilesEndNotice";
import { LoadingGrid } from "@/components/ui/Loading";
import { getGallery } from "@/lib/client-files-data";
import { nameFor, namesByPhone, photosByPhone } from "@/lib/clients";
import { getClients } from "@/lib/clients-data";
import { getBusiness } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { daysToDeletion, deletedOn } from "@/lib/gallery";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";

// One client in the gallery: the visit in the address, and that client's other visits.

export const metadata: Metadata = { title: "Gallery" };

async function Client({ params }: { params: PageProps<"/app/gallery/[id]">["params"] }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const { id } = await params;
  const g = await getGallery(user, b, id);
  if (!g?.folders.length) redirect("/app/gallery");
  const now = new Date();
  const first = [...g.folders].sort((x, y) => Number(y.id === id) - Number(x.id === id));
  const clients = await getClients(user);
  const name = nameFor(namesByPhone(clients), first[0].phone, first[0].name);
  const plus = plusUnlocked(b, now);
  return (
    <>
      <h1 className="text-heading">{name}</h1>
      {!plus && g.endsOn && <FilesEndNotice on={deletedOn(g.endsOn)} days={daysToDeletion(g.endsOn, now)} />}
      <ClientGallery
        name={name}
        folders={first}
        when={Object.fromEntries(first.map((f) => [f.id, shortDate(f.startsAt)]))}
        now={now.toISOString()}
        ended={!plus}
        photo={first[0].phone && photosByPhone(clients)[first[0].phone]}
        business={{ name: b.name, slug: b.slug, collections: (b.collections ?? []).map(({ id, name, serviceName }) => ({ id, name, serviceName })) }}
      />
    </>
  );
}

export default function ClientGalleryPage(props: PageProps<"/app/gallery/[id]">) {
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-4 px-4 pt-2 pb-10 sm:px-6 lg:pt-8">
      <Link href="/app/gallery" className="inline-flex min-h-11 w-fit items-center gap-1 font-semibold text-brand">
        <ChevronLeft size={18} aria-hidden="true" /> Gallery
      </Link>
      <Suspense fallback={<LoadingGrid />}>
        <Client params={props.params} />
      </Suspense>
    </div>
  );
}
