import { NextResponse } from "next/server";
import { fileKind } from "@/lib/client-files";
import { addFile, deleteFiles, finishFile, openDelivery, ownerFileUrl, ownerPreview, pieceUrls, previewDone, previewUrl, sendDelivery, setClientPhoto, stopDelivery } from "@/lib/client-files-data";
import { getBusiness } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";

// The owner's side of sending files to a customer (docs/FILE_DELIVERY.md): what to upload where, and
// "is it all there?". The files themselves go straight from the phone to storage. A plain endpoint, not
// server actions, so several uploads can ask at once. The database checks the owner and Tikka Plus.

const noStore = { "Cache-Control": "no-store" };
const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

const ids = (x: unknown) => (Array.isArray(x) ? x.map(String).slice(0, 500) : []);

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
      // For good: out of the gallery and off any link.
      case "remove":
        return say({ kind: (await deleteFiles(user, ids(x.ids ?? [id]))) ? "ok" : "not_found" });
      case "send":
        return say(await sendDelivery(user, id, ids(x.files)));
      // "Use as their picture" (on), or take it off.
      case "face":
        return say({ kind: (await setClientPhoto(user, id, x.on === true)) ? "ok" : "not_found" });
      case "stop":
        return say({ kind: (await stopDelivery(user, id)) ? "ok" : "not_found" });
    }
    return say({ kind: "error" }, 400);
  } catch (e) {
    console.error("[files]", e instanceof Error ? e.message : e);
    return say({ kind: "error" }, 502);
  }
}

/** The owner's small picture of a file already up, or (?how=open, ?how=save) the file itself. */
export async function GET(request: Request) {
  const user = await getOwnerUser();
  const q = new URL(request.url).searchParams;
  const id = q.get("id") ?? "";
  const how = q.get("how");
  const url = user?.role === "owner" ? await (how === "open" || how === "save" ? ownerFileUrl(user, id, how) : ownerPreview(user, id)).catch(() => null) : null;
  return url ? NextResponse.redirect(url, { status: 302, headers: noStore }) : new NextResponse(null, { status: 404 });
}
