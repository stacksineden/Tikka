import "@/components/business/site.css";
import { readdirSync, statSync } from "node:fs";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ClientFilesPage } from "@/components/files/ClientFilesPage";
import type { ClientPage } from "@/lib/client-files-data";

/** Development only: the customer's download page with made-up files (pictures from public/dev, by a
 *  relative link instead of a real token; nothing is stored). */
async function Page() {
  await connection();
  const dir = "public/dev/hero/src";
  const files = readdirSync(dir).filter((f) => f.endsWith(".webp")).slice(0, 7).map((id) => ({ id, name: id, kind: "photo", mime: "image/webp", bytes: statSync(`${dir}/${id}`).size, preview: true }));
  const page = { name: "Joy", what: "Soft glam", sentAt: new Date().toISOString(), live: true, files } as unknown as ClientPage;
  return <ClientFilesPage token="../../dev/hero/src" page={page} from={{ name: "Glow Studio", slug: "glow", color: "#9C3B5C", onColor: "#FFFFFF", made: true }} now={new Date().toISOString()} />;
}
export default function Dev() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}
