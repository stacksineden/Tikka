import { type NextRequest } from "next/server";
import { statementPdf } from "@/lib/statement-pdf";
import { sampleStatement } from "@/lib/statement-sample";

// DEV ONLY: the sample statement's PDF.
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const { s } = sampleStatement({ months: q.get("m") ?? undefined, spending: q.get("spending") !== "no" });
  const pdf = await statementPdf(s, { name: "Glow Studio", place: "Lekki, Lagos", slug: "glowstudio", idChecked: true }, new Date("2027-01-04T12:00:00Z"), { names: q.get("names") !== "no" });
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf" } });
}
