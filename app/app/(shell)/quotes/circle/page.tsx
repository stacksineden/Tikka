import { redirect } from "next/navigation";

// Your circle has its own place in the menu since 24 Dec 2026; old links still arrive.
export default function OldCirclePage() {
  redirect("/app/circle");
}
