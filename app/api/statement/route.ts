import { type NextRequest } from "next/server";
import { getBusiness } from "@/lib/data";
import { place } from "@/lib/format";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { statementPdf } from "@/lib/statement-pdf";
import { getStatement } from "@/lib/statement-data";

// The business statement as a PDF: the owner's own business, with Tikka Plus. Anyone else gets nothing.
export async function GET(request: NextRequest) {
  const user = await getOwnerUser();
  if (!user) return new Response("Only the business owner can download the statement.", { status: 403 });
  const b = await getBusiness(user);
  if (!b) return new Response("Not found", { status: 404 });
  if (!plusUnlocked(b)) return new Response("The business statement is part of Tikka Plus.", { status: 403 });
  const now = new Date();
  const { s } = await getStatement(user, request.nextUrl.searchParams.get("m") ?? undefined, now);
  if (!s) return new Response("Your statement is ready once you record your first payment.", { status: 404 });
  const pdf = await statementPdf(s, { name: b.name, place: place(b.area, b.city), slug: b.slug, idChecked: !!b.idChecked }, now, { names: request.nextUrl.searchParams.get("names") !== "no" });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${b.slug}-statement-${s.from}-to-${s.lastDay}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
