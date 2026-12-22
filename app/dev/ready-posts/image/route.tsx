import type { NextRequest } from "next/server";
import { isPageStyle } from "@/lib/page";
import { readyPostImage } from "@/lib/post-art";
import { SAMPLE_BUSINESSES, SAMPLE_KINDS, type SampleKind } from "@/lib/ready-post-samples";

// DEV ONLY: one sample ready post. ?b=makeup|photo&s=<page style>&k=<kind>&f=status|square&w=preview
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const sp = request.nextUrl.searchParams;
  const sample = SAMPLE_BUSINESSES[sp.get("b") === "photo" ? "photo" : "makeup"];
  const style = sp.get("s");
  const kind = sp.get("k") as SampleKind;
  if (!isPageStyle(style) || !SAMPLE_KINDS.includes(kind)) return new Response("Not found", { status: 404 });
  return readyPostImage(sample.posts[kind], { ...sample.business, style }, sp.get("f") === "square" ? "square" : "status", { preview: sp.get("w") === "preview" });
}
