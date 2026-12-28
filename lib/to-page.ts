// Browser only: puts a client's finished photo or video on the business's own page, from the send sheet
// or the gallery. Photos already in storage go from their 1600px copy, which is as big as the page shows.

import { addPhoto, addVideoAction } from "@/app/app/actions";
import type { FileKind } from "./client-files";
import { capturePoster, preparePortfolio, readVideo, uploadPhoto } from "./media-client";
import { sendVideo } from "./video-upload";

export async function putOnPage(f: { name: string; kind: FileKind; thumb?: string; file?: File }, collectionId?: string): Promise<void> {
  let r: { ok: true } | { ok: false; error: string };
  if (f.kind === "photo") {
    const file = f.file ?? new File([await (await fetch(f.thumb!)).blob()], f.name, { type: "image/jpeg" });
    const p = await preparePortfolio(file);
    const [url, thumbUrl] = await Promise.all([uploadPhoto(p.url, "portfolio"), uploadPhoto(p.thumbUrl, "portfolio")]);
    r = await addPhoto({ url, thumbUrl, collectionId, ...p.details });
  } else {
    const { video, duration, url: local } = await readVideo(f.file!);
    const [url, thumbUrl] = await Promise.all([sendVideo(f.file!, "portfolio", duration), capturePoster(video, Math.min(1, duration / 2)).then((t) => uploadPhoto(t, "portfolio"))]);
    URL.revokeObjectURL(local);
    r = await addVideoAction({ url, thumbUrl, seconds: duration, collectionId });
  }
  if (!r.ok) throw new Error(r.error);
}
