import { NextResponse } from "next/server";
import { rewardWords, welcomeWords } from "@/lib/bring-friend";
import { getFriendInvite } from "@/lib/loyalty-data";

// Bring a friend: what a friend opening a customer's link sees on the business page ("Ada sent you:
// ₦2,000 off your first visit"). The first name and the reward only, never a number; nothing when the
// link isn't live or belongs to another business.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const ref = params.get("ref") ?? "";
  const slug = params.get("slug") ?? "";
  if (!/^[\w-]{8,40}$/.test(ref)) return NextResponse.json({ invite: null });
  const invite = await getFriendInvite(ref).catch(() => null);
  if (!invite || invite.slug !== slug) return NextResponse.json({ invite: null });
  return NextResponse.json(
    { invite: { from: invite.from, welcome: welcomeWords(invite.welcome), label: rewardWords(invite.welcome) } },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
