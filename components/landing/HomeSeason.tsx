import "./home-season.css";

// The season on Tikka's homepage: the same idea as the business pages (components/business/Season.tsx),
// a large real-looking branch hanging from the top corner. No drawn lights, and no greeting in words: next
// to the headline it looked stuck on (founder, 24 Dec 2026). The picture is Gallery's branch: gold bows and glass baubles full of lights.
// Shown by data-greet (lib/promo.ts): through 7 January.
//
// reveal: the page opens dark, the lights in the baubles come on, and their glow spreads out until the
// whole hero is lit (under two seconds, CSS only; once per visit, none of it for reduced motion). The words are on the
// page all along, so nothing waits for it and the buttons work from the first moment.
export function HomeSeason({ reveal = false }: { reveal?: boolean }) {
  return (
    <>
      <div aria-hidden="true" className={`hs ${reveal ? "hs-lit" : ""}`}>
        <i />
      </div>
      {reveal && (
        <div aria-hidden="true" className="hs-dark">
          <b />
          <i />
        </div>
      )}
    </>
  );
}
