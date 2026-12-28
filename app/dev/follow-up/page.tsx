import { notFound } from "next/navigation";
import { BottomBar, MobileHeader, SideNavList, type AccountSummary } from "@/components/dashboard/Nav";
import { FollowUpScreen } from "@/components/follow-up/FollowUpScreen";
import { birthdayMemory } from "@/lib/birthday-memory";
import type { FollowUp, FollowUpKind } from "@/lib/follow-up";

// DEV ONLY: Who to message with one made-up client for each reason.

const account: AccountSummary = { businessName: "Glow Studio", initials: "GS", email: "owner@example.com", rating: 4.9 };
const ROWS: [string, FollowUpKind, string, string][] = [
  ["Bisi", "started", "Wanted Soft glam · Sat 2 Jan, 1:00pm", "Hi Bisi, it's Glow Studio. I saw you wanted to book soft glam for Saturday but didn't finish. Shall I keep the time for you?"],
  ["Halima", "review", "Knotless braids · Sat 26 Dec", "Hi Halima, thank you for coming in on Saturday. How was it? Tell us here: usetikka.com/bk/example"],
  ["Ngozi", "birthday", "3 January, in 7 days · Free lashes", "Hi Ngozi! Your birthday is coming up 🎉 We have free lashes saved for you. Shall I book you in?"],
  ["Teni", "due", "Knotless braids · 6 weeks ago", "Hi Teni! It's Glow Studio. It's been 6 weeks since your knotless braids, so you might be due for the next one. Want me to book you in this week?"],
  ["Oluwaseun Adebayo-Williams", "unused", "Free lashes · until Sat 2 Jan", "Hi Oluwaseun! Just checking in: you still have free lashes with us, any time until Sat 2 Jan. When would you like to come in?"],
  ["Funke", "aftercare", "Gel nails · yesterday", "Hi Funke, thank you for coming in yesterday. Oil your cuticles every night, and wear gloves for washing up."],
  ["Chioma", "back", "Last came 4 months ago · 1 visit", "Hi Chioma, it's Glow Studio. It's been a while, how are you? Shall I book you in?"],
];
const memory = birthdayMemory(
  [["/dev/hero/src/glow.webp", "2026-10-10"], ["/dev/hero/src/glow-service.webp", "2026-07-02"], ["/dev/hero/src/imole.webp", "2026-01-02"]].map(([id, day]) => ({ id, at: `${day}T10:00:00Z`, service: "Soft glam" })),
  undefined,
  { name: "Ngozi", business: "Glow Studio", days: 7, day: "2027-01-03", reward: null, link: "usetikka.com/glowstudio" },
  new Date("2026-12-27T09:00:00Z"),
)!;
const items: FollowUp[] = ROWS.map(([name, kind, why, message], i) => ({ phone: `234803000000${i}`, clientKey: name.toLowerCase(), name, kind, ref: "x", why, message, also: [], ...(kind === "birthday" ? { memory } : {}) }));

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="min-h-dvh bg-surface pb-24 lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="hidden border-r border-line bg-surface-raised px-3 py-5 lg:block">
        <SideNavList path="/app/follow-up" />
      </aside>
      <div>
        <MobileHeader account={account} />
        <main className="mx-auto grid max-w-2xl gap-5 px-4 pt-4 lg:pt-8">
          <FollowUpScreen items={items} cameBack={{ sent: 11, came: 4 }} backOffer={null} defaultOffer="a free ₦3,000 add-on" services={[{ id: "1", name: "Knotless braids", days: null, guess: 42 }]} aftercare={[{ name: "Knotless braids", own: null, ready: ["Wear a satin bonnet at night", "Oil your scalp twice a week"] }]} />
        </main>
      </div>
      <BottomBar account={account} path="/app/follow-up" />
    </div>
  );
}
