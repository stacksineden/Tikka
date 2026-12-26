import { after, NextResponse } from "next/server";
import { fileKind } from "@/lib/client-files";
import { addFile, finishFile, openDelivery, ownerPreview, pieceUrls, previewDone, previewUrl, purgeDeliveries, removeFile, sendDelivery, deleteDelivery } from "@/lib/client-files-data";
import { getBusiness } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";

// The owner's side of sending files to a customer (docs/FILE_DELIVERY.md): what to upload where, and
// "is it all there?". The files themselves go straight from the phone to storage. A plain endpoint, not
// server actions, so several uploads can ask at once. The database checks the owner and Tikka Plus.

const noStore = { "Cache-Control": "no-store" };
const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

export async function POST(request: Request) {
  // Only Tikka's own pages: the session cookie is sent along, so another site mustn't be able to ask.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return say({ kind: "error" }, 403);
  const x = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const user = await getOwnerUser();
  const b = user?.role === "owner" ? await getBusiness(user) : null;
  if (!x) return say({ kind: "error" }, 400);
  if (!user || !b) return say({ kind: "signed_out" }, 401);
  const id = String(x.id ?? "").slice(0, 60);
  try {
    switch (x.do) {
      case "open":
        return say(await openDelivery(user, b, id));
      case "add": {
        const f = (x.file ?? {}) as Record<string, unknown>;
        const mime = String(f.mime ?? "").toLowerCase();
        const kind = fileKind(mime);
        const bytes = Number(f.bytes);
        if (!kind || !Number.isSafeInteger(bytes) || bytes < 1) return say({ kind: "bad" });
        return say(await addFile(user, b, id, { kind, mime, bytes, name: String(f.name ?? "file").replace(/[\u0000-\u001f/\\]/g, " ").trim().slice(0, 120) || "file", fingerprint: String(f.fingerprint ?? "").slice(0, 300) }));
      }
      case "pieces": {
        const urls = await pieceUrls(user, id, Array.isArray(x.parts) ? x.parts.map(Number) : []);
        return urls ? say({ kind: "ok", urls }) : say({ kind: "not_found" }, 404);
      }
      case "finish":
        return say({ kind: (await finishFile(user, id)) ? "done" : "missing" });
      case "preview": {
        const url = await previewUrl(user, id);
        return url ? say({ kind: "ok", url }) : say({ kind: "not_found" }, 404);
      }
      case "previewed":
        await previewDone(user, id);
        return say({ kind: "ok" });
      case "remove":
        return say({ kind: (await removeFile(user, id)) ? "ok" : "not_found" });
      case "send":
        return say(await sendDelivery(user, id));
      case "delete": {
        const ok = await deleteDelivery(user, b, id);
        // The link has stopped; the files go now, or with the daily job if storage doesn't answer.
        if (ok) after(() => purgeDeliveries().catch(() => 0));
        return say({ kind: ok ? "ok" : "not_found" });
      }
    }
    return say({ kind: "error" }, 400);
  } catch (e) {
    console.error("[files]", e instanceof Error ? e.message : e);
    return say({ kind: "error" }, 502);
  }
}

/** The owner's small picture of a file already up. */
export async function GET(request: Request) {
  const user = await getOwnerUser();
  const url = user?.role === "owner" ? await ownerPreview(user, new URL(request.url).searchParams.get("id") ?? "") : null;
  return url ? NextResponse.redirect(url, { status: 302, headers: noStore }) : new NextResponse(null, { status: 404 });
}
