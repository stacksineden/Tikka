// "What businesses say" on the landing page (23 Dec 2026): real owners' own words, copied exactly
// from what they sent us or posted, never rewritten (a cut is shown with "…"). A quote goes live only once the owner has said yes to
// being named on the site: set `approved` to true then. Until that, it shows in development only,
// and with no approved quote the whole section stays off the live site.

export interface Story {
  quote: string;
  /** First name only. Left out when they spoke as the business. */
  name?: string;
  business: string;
  /** "Apete, Ibadan" */
  place: string;
  /** Their page on Tikka, so visitors can see it's real. */
  slug: string;
  approved: boolean;
}

export const STORIES: Story[] = [
  {
    // Sent to Chidinma on WhatsApp, 23 Dec 2026.
    quote: "I don’t even stress when customers want to book me, I just send my website link for my clients to check the price and see what they want to do.",
    name: "Debby",
    business: "Divora Beauty",
    place: "Apete, Ibadan",
    slug: "divorabeauty",
    approved: true,
  },
  {
    // Posted publicly by the business, 23 Dec 2026; they told Samuel we can use it. Cut for length, only
    // a missing space after a comma added.
    quote:
      "I struggled with how to schedule clients, I lost some of my clients due to late reply… i wasn’t able to keep track of my finances at some point too, I have always had issues like this until I met tikka it helps me add bookings schedule my appointments, keeps track of my finances, it took care of a lot of things and it does follow up for me too",
    business: "Maril kay",
    place: "Alarere, Ibadan",
    slug: "marilkay",
    approved: true,
  },
];

/** The quotes visitors may see: approved ones, and in development the waiting ones too. */
export function storiesToShow(list: Story[] = STORIES, production = process.env.NODE_ENV === "production"): Story[] {
  return production ? list.filter((s) => s.approved) : list;
}
