import { type NextRequest } from "next/server";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { loadMoney } from "@/lib/money-data";
import { isPeriod, reportCsv } from "@/lib/money-report";
import { getSessionUser } from "@/lib/session";

// The Money report as a spreadsheet (CSV): owners only. Staff and signed-out callers get nothing.
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== "owner") return new Response("Only the business owner can download the money report.", { status: 403 });
  const p = request.nextUrl.searchParams.get("p");
  const period = isPeriod(p) ? p : "week";
  const [b, { report }] = await Promise.all([getBusiness(user), loadMoney(user, period, new Date())]);
  if (b && !plusUnlocked(b)) return new Response("The money report is part of Tikka Plus.", { status: 403 });
  const from = report.range.from.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  return new Response(reportCsv(report, b?.name ?? "Your business"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="money-${period}-${from}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
