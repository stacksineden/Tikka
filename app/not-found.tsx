import type { Metadata } from "next";
import { NotHere } from "@/components/site/NotHere";

// Every missing page and every notFound() in the app (there's one root layout), instead of Next's bare 404.
export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return <NotHere />;
}
