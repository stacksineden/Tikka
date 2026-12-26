import { NextResponse } from "next/server";
import { clientFileUrl, ownsDelivery } from "@/lib/client-files-data";

// One photo or video from a customer's link (usetikka.com/f/<token>): a small picture (?how=preview), to
// look at (?how=open), or to save (?how=save). Each tap gets a fresh address at storage, so a copied one
// stops working, and nothing opens after the last day. The owner looking at their own link doesn't count as
// the customer saving it.

export async function GET(request: Request, { params }: RouteContext<"/api/f/[token]/[file]">) {
  const { token, file } = await params;
  const how = new URL(request.url).searchParams.get("how");
  const count = how === "save" && !(await ownsDelivery(token).catch(() => false));
  const url = await clientFileUrl(token, file, how === "save" || how === "open" ? how : "preview", count).catch(() => null);
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };
  return url ? NextResponse.redirect(url, { status: 302, headers }) : new NextResponse(null, { status: 404, headers });
}
