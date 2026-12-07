import "./verified-seal.css";

// "Verified on Tikka" on a business page, in every page style; "ID checked by Tikka" (with a shield)
// once Tikka admin approved the owner's ID (businesses.id_checked), so customers see it without tapping. A small ticket: Tikka's own one-colour
// mark (design/logos/tikka-lockup-mono-*.svg, not redrawn: the ticket with its notches, perforation and
// the spark cut out), a perforation with punched notches, then "Verified on" and the tikka wordmark.
// Everything is currentColor, so it takes each style's own ink, over a photo or a plain wall. Tapping it
// opens a short note on what Verified means (native popover: no JavaScript).

const MARK_PERF = [21.5, 26.1, 30.7, 35.3, 39.9];
const SPARK = "M32.00,14.84 C32.84,22.04 34.40,23.60 41.60,24.44 C34.40,25.28 32.84,26.84 32.00,34.04 C31.16,26.84 29.60,25.28 22.40,24.44 C29.60,23.60 31.16,22.04 32.00,14.84Z";
const WORD =
  "M268 13Q175 13 131.0 -36.5Q87 -86 87 -195V-402H12L15 -527H69Q101 -528 117.5 -537.0Q134 -546 138 -571L151 -645H242V-528H369V-397H242V-202Q242 -168 258.5 -152.0Q275 -136 309 -136Q328 -136 345.0 -140.0Q362 -144 373 -151V-2Q341 8 314.5 10.5Q288 13 268 13Z M450 0V-528H611V0Z M718 0V-721H876V-323Q905 -344 930.5 -368.0Q956 -392 977.5 -418.0Q999 -444 1016.5 -471.5Q1034 -499 1047 -528H1231Q1218 -489 1195.0 -450.5Q1172 -412 1139.0 -379.5Q1106 -347 1060.5 -324.0Q1015 -301 958 -293V-275Q1030 -289 1076.5 -275.5Q1123 -262 1151.0 -232.0Q1179 -202 1194.0 -162.0Q1209 -122 1219 -83L1240 0H1065L1055 -50Q1045 -99 1031.5 -134.0Q1018 -169 993.0 -188.5Q968 -208 921 -208H876V0Z M1305 0V-721H1463V-323Q1492 -344 1517.5 -368.0Q1543 -392 1564.5 -418.0Q1586 -444 1603.5 -471.5Q1621 -499 1634 -528H1818Q1805 -489 1782.0 -450.5Q1759 -412 1726.0 -379.5Q1693 -347 1647.5 -324.0Q1602 -301 1545 -293V-275Q1617 -289 1663.5 -275.5Q1710 -262 1738.0 -232.0Q1766 -202 1781.0 -162.0Q1796 -122 1806 -83L1827 0H1652L1642 -50Q1632 -99 1618.5 -134.0Q1605 -169 1580.0 -188.5Q1555 -208 1508 -208H1463V0Z M2016 14Q1972 14 1938.0 -3.5Q1904 -21 1885.0 -54.5Q1866 -88 1866 -136Q1866 -181 1883.5 -210.5Q1901 -240 1934.5 -257.5Q1968 -275 2015.0 -286.5Q2062 -298 2122 -307Q2151 -312 2170.5 -316.5Q2190 -321 2200.0 -331.0Q2210 -341 2210 -360Q2210 -385 2192.0 -403.0Q2174 -421 2134 -421Q2106 -421 2083.5 -411.0Q2061 -401 2045.0 -382.0Q2029 -363 2021 -336L1879 -378Q1892 -420 1915.5 -451.0Q1939 -482 1972.0 -502.5Q2005 -523 2047.5 -532.5Q2090 -542 2138 -542Q2218 -542 2268.5 -516.5Q2319 -491 2343.5 -437.5Q2368 -384 2368 -300V-219Q2368 -183 2369.5 -146.5Q2371 -110 2373.5 -73.5Q2376 -37 2380 0H2238Q2234 -23 2230.0 -55.5Q2226 -88 2224 -122H2205Q2191 -84 2164.5 -52.5Q2138 -21 2100.5 -3.5Q2063 14 2016 14ZM2089 -100Q2107 -100 2125.5 -106.5Q2144 -113 2161.0 -124.5Q2178 -136 2192.0 -153.0Q2206 -170 2213 -190L2211 -269L2233 -264Q2214 -252 2191.0 -245.0Q2168 -238 2144.5 -234.0Q2121 -230 2098.5 -225.5Q2076 -221 2058.5 -214.0Q2041 -207 2031.0 -195.0Q2021 -183 2021 -162Q2021 -134 2040.0 -117.0Q2059 -100 2089 -100Z";
const WORD_SPARK = "M531.00,-818.00 C542.20,-722.00 563.00,-701.20 659.00,-690.00 C563.00,-678.80 542.20,-658.00 531.00,-562.00 C519.80,-658.00 499.00,-678.80 403.00,-690.00 C499.00,-701.20 519.80,-722.00 531.00,-818.00Z";

/** Tikka's one-colour mark (the ticket with the spark cut out), in currentColor. */
export function TikkaMarkMono({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="10 2 44 60" aria-hidden="true" focusable="false">
      <defs>
        <mask id="vs-cut" maskUnits="userSpaceOnUse" x="-8" y="-8" width="80" height="80">
          <rect width="64" height="64" fill="#fff" />
          <circle cx="16.5" cy="43.9" r="3" fill="#000" />
          <circle cx="47.5" cy="43.9" r="3" fill="#000" />
          {MARK_PERF.map((x) => (
            <rect key={x} x={x} y="43" width="2.6" height="1.8" fill="#000" />
          ))}
          <path d={SPARK} fill="#000" />
        </mask>
      </defs>
      <g transform="rotate(-12 32 32)" mask="url(#vs-cut)">
        <rect x="16.5" y="5" width="31" height="54" rx="4" fill="currentColor" />
      </g>
    </svg>
  );
}

/** A small shield with a tick, in currentColor: the seal says "ID checked" with it. */
function ShieldMono({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2.5 4.5 5.5v6c0 4.6 3.1 8.6 7.5 10 4.4-1.4 7.5-5.4 7.5-10v-6z" />
      <path d="m8.6 12.2 2.4 2.4 4.6-4.8" />
    </svg>
  );
}

/** The tikka wordmark, in currentColor. */
export function TikkaWordMono({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 -830 2390 845" aria-hidden="true" focusable="false">
      <path fill="currentColor" d={WORD} />
      <path fill="currentColor" transform="rotate(-12 531.0 -690)" d={WORD_SPARK} />
    </svg>
  );
}

/**
 * The seal. `id` must be unique on the page (it names the note it opens). `className` lets a page
 * style set its own look through the --vs-* variables in verified-seal.css.
 */
export function VerifiedSeal({ id, name, idChecked, className = "" }: { id: string; name: string; idChecked?: boolean; className?: string }) {
  const note = `${id}-note`;
  return (
    <>
      <button
        type="button"
        className={`vs ${idChecked ? "vs-id" : ""} ${className}`}
        popoverTarget={note}
        aria-label={idChecked ? "ID checked by Tikka. What this means" : "Verified on Tikka. What this means"}
      >
        <span className="vs-mark">
          <TikkaMarkMono />
        </span>
        <span className="vs-perf" aria-hidden="true" />
        <span className="vs-text">
          {idChecked && <ShieldMono className="vs-shield" />}
          <span className="vs-word">{idChecked ? "ID checked" : "Verified"}</span>
          <span className="vs-on">{idChecked ? "by" : "on"}</span>
          <TikkaWordMono className="vs-tikka" />
        </span>
      </button>
      <div id={note} popover="auto" className="vs-note" role="dialog" aria-labelledby={`${note}-h`}>
        <span className="vs-note-mark">
          <TikkaMarkMono />
        </span>
        <p id={`${note}-h`} className="vs-note-h">
          {idChecked ? "ID checked by Tikka" : "Verified on Tikka"}
        </p>
        <p className="vs-note-p">
          {idChecked
            ? <>We checked the ID of the person who runs {name}, so you know who you&rsquo;re booking and paying.</>
            : <>Tikka has checked who runs {name}, so you know who you&rsquo;re booking with.</>}
        </p>
        <button type="button" className="vs-note-close" popoverTarget={note} popoverTargetAction="hide">
          Got it
        </button>
      </div>
    </>
  );
}
