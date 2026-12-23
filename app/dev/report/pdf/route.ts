import { type NextRequest } from "next/server";
import { sampleReport } from "@/lib/month-report-sample";
import { reportPdf } from "@/lib/report-art";

// DEV ONLY: the sample report's PDF.
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const pdf = await reportPdf(sampleReport({ spending: request.nextUrl.searchParams.get("spending") !== "no" }), { name: "Glow Studio", place: "Lekki, Lagos" }, new Date("2027-01-02T12:00:00Z"));
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf" } });
}
