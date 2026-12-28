import { NextResponse } from "next/server";
import { ownerPreview } from "@/lib/client-files-data";
import { getOwnerUser } from "@/lib/session";

// A client's picture, small (a few KB) for lists: GET ?id=<file>, the owner's own files only. Cropped
// around what stands out in the photo, usually the face. Kept on the owner's phone, so a long list of
// clients is only downloaded once; a different picture has a different address.

const gone = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const user = await getOwnerUser();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  try {
    const url = user?.role === "owner" ? await ownerPreview(user, id) : null;
    const photo = url ? await fetch(url, { cache: "no-store" }) : null;
    if (!photo?.ok) return gone();
    const sharp = (await import("sharp")).default;
    const small = await sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 40_000_000 }).resize({ width: 192, height: 192, fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 78 }).toBuffer();
    return new NextResponse(new Uint8Array(small), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=2592000, immutable" } });
  } catch (e) {
    console.error("[client-photo]", e instanceof Error ? e.message : e);
    return gone();
  }
}
