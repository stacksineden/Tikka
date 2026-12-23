import { type NextRequest } from "next/server";
import { getBusiness } from "@/lib/data";
import { place } from "@/lib/format";
import { getMonthReport } from "@/lib/month-report-data";
import { plusUnlocked } from "@/lib/plus";
import { reportPdf } from "@/lib/report-art";
import { getOwnerUser } from "@/lib/session";

// The monthly report as a PDF: the owner's own business, with Tikka Plus. Anyone else gets nothing.
export async function GET(request: NextRequest) {
  const user = await getOwnerUser();
  if (!user) return new Response("Only the business owner can download the report.", { status: 403 });
  const b = await getBusiness(user);
  if (!b) return new Response("Not found", { status: 404 });
  if (!plusUnlocked(b)) return new Response("The monthly report is part of Tikka Plus.", { status: 403 });
  const now = new Date();
  const { report } = await getMonthReport(user, b, request.nextUrl.searchParams.get("m") ?? undefined, now);
  const pdf = await reportPdf(report, { name: b.name, place: place(b.area, b.city) }, now);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${b.slug}-report-${report.key}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
