import { ChevronRight, MessageCircleHeart } from "lucide-react";
import Link from "next/link";

/** Today's card: "3 messages to send" (Follow up, lib/follow-up.ts). Owners only. */
export function FollowUpCard({ names }: { names: string[] }) {
  const n = names.length;
  const firsts = names.map((x) => x.trim().split(/\s+/)[0]);
  const who = n === 1 ? firsts[0] : n === 2 ? `${firsts[0]} and ${firsts[1]}` : `${firsts[0]}, ${firsts[1]} and ${n - 2} more`;
  return (
    <Link href="/app/follow-up" className="flex min-h-11 items-center gap-3 rounded-card border border-line bg-surface-raised p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
        <MessageCircleHeart size={20} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[17px]">
          {n} {n === 1 ? "message" : "messages"} to send
        </b>
        <span className="text-caption block text-ink-muted">{who}: thank-yous, reminders and people due back.</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
    </Link>
  );
}
