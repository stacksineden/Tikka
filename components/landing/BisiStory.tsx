import type { CSSProperties } from "react";
import Link from "next/link";
import { payWords } from "@/lib/transfers";
import "./bisi-story.css";

// The homepage's middle (27 Dec 2026): one client's story instead of a list of features. The hero's Bisi
// asks "how much?", books, pays, comes, gets her photos, comes back for her birthday and brings Tola.
// The first four steps are free, the last three come with Tikka Plus. Real screens of the hero's made-up
// Glow Studio: the hero's own pictures, and public/landing/story from scripts/story-screens.mjs. No script.

/* eslint-disable @next/next/no-img-element */

type Step = { when: string; title: string; body: string; src: string; w: number; h: number; /** Which part of the screen shows, on phones and on wider screens: 0% is its top, 100% its bottom. */ y: [phone: string, wide: string]; alt: string };

const HERO = { w: 660, h: 1185 };
const STORY = { w: 600, h: 1077 };

function Steps({ steps, from }: { steps: Step[]; from: number }) {
  return steps.map((s, i) => (
    <li key={s.title} className="bs-step">
      <div className="bs-words">
        <p className="flex items-center gap-2.5 text-[14px] font-semibold text-on-night-muted">
          <span className="grid size-7 shrink-0 place-items-center rounded-pill bg-on-night text-[14px] font-bold text-night">{from + i}</span>
          {s.when}
        </p>
        <h4 className="mt-3 text-[21px] leading-[1.2] font-extrabold tracking-[-0.015em] text-on-night">{s.title}</h4>
        <p className="text-body mt-1.5 text-on-night-muted">{s.body}</p>
      </div>
      <div className="bs-phone">
        <img src={s.src} width={s.w} height={s.h} alt={s.alt} loading="lazy" decoding="async" style={{ "--y": s.y[0], "--wy": s.y[1] } as CSSProperties} />
      </div>
    </li>
  ));
}

function Chapter({ title, tag }: { title: string; tag: string }) {
  return (
    <h3 className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[24px] leading-tight font-extrabold tracking-[-0.02em] text-on-night sm:text-[28px]">
      {title}
      <span className="rounded-pill px-3 py-1 text-[13px] font-semibold tracking-normal text-on-night ring-1 ring-on-night-muted/50">{tag}</span>
    </h3>
  );
}

export function BisiStory({ transfers = false }: { transfers?: boolean }) {
  const pay = payWords(transfers);
  const booked: Step[] = [
    { when: "Saturday, 10:15am", title: "Bisi asks “How much?”", body: "You're doing someone's face, so you just send your link. Your work and your prices are on it.", src: "/landing/hero/m-glow-services.webp", ...HERO, y: ["88%", "100%"], alt: "Your page: Creative glam, ₦35,000, with a photo of the work" },
    { when: "10:17am", title: "She picks 1pm herself", body: "Only your free times show, so nobody books when you're busy.", src: "/landing/hero/m-glow-picked.webp", ...HERO, y: ["0%", "0%"], alt: "The booking page: today's free times, with 1:00pm picked" },
    { when: "10:19am", title: "She pays ₦10,500 to hold it", body: `${pay.arrives}. If she doesn't come, you keep it.`, src: "/landing/hero/m-glow-pay.webp", ...HERO, y: ["100%", "100%"], alt: "Check and pay your deposit: ₦10,500 now, ₦24,500 at the appointment" },
    { when: "2:30pm", title: "You finish, she pays the rest", body: "Tikka already knows what's left. Tap how she paid, and you're done.", src: "/landing/story/today.webp", ...STORY, y: ["53%", "100%"], alt: "Your phone: Bisi has ₦24,500 left to pay, by cash, transfer or a payment link" },
  ];
  const back: Step[] = [
    { when: "That evening", title: "You send her photos and videos", body: "All of them in one link, in full quality. Not one by one on WhatsApp.", src: "/landing/story/files.webp", ...STORY, y: ["12%", "0%"], alt: "Bisi's link: Bisi, your photos are ready, with Download all" },
    { when: "February", title: "Her birthday is in 3 weeks", body: "Tikka tells you, with the message already written. You tap Send.", src: "/landing/story/birthday.webp", ...STORY, y: ["80%", "0%"], alt: "Birthday coming up: Bisi, 14 March, with a message ready to send" },
    { when: "March", title: "She comes back, and sends Tola", body: "Tola gets ₦2,000 off her first visit. Bisi gets a thank-you from you.", src: "/landing/story/friend.webp", ...STORY, y: ["0%", "0%"], alt: "Your page, as Tola sees it: Bisi sent you. ₦2,000 off your first visit" },
  ];
  return (
    <section id="story" className="stage scroll-mt-6 bg-night px-5 py-14 text-on-night sm:px-6 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <h2 className="text-heading text-on-night sm:text-display-lg">How one client becomes two</h2>
        <p className="text-body-lg mt-3 max-w-xl text-on-night-muted">This is Bisi. She just saw your work on Instagram.</p>

        <div className="mt-10 sm:mt-12">
          <Chapter title="Get her booked" tag="Free" />
          <ol className="bs-steps">
            <Steps steps={booked} from={1} />
          </ol>
        </div>

        <div className="mt-14 sm:mt-16">
          <Chapter title="Bring her back" tag="With Tikka Plus" />
          <ol className="bs-steps" start={5}>
            <Steps steps={back} from={5} />
            <li className="bs-end">
              <p className="text-[28px] leading-[1.1] font-extrabold tracking-[-0.025em] text-on-night lg:text-[32px]">One “How much?” became two clients.</p>
              <p className="text-body mt-3 text-on-night-muted">And you never put your brush down to chase anyone.</p>
              <Link href="/sign-up" className="btn btn-paper btn-lg mt-6 w-full">
                Start free
              </Link>
            </li>
          </ol>
        </div>

        <p className="text-caption mt-10 max-w-3xl text-on-night-muted">Also free: home visits with your travel fee, whole days for brides, and a waitlist for full days. {pay.depositSmall}</p>
      </div>
    </section>
  );
}
