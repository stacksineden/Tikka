import { OwnWords } from "@/components/business/OwnWords";
import { BudgetAsk } from "../BudgetAsk";
import "./styles.css";
import "./portfolio.css";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { VerifiedSeal } from "@/components/business/VerifiedSeal";
import { hasPlus } from "@/lib/plus";
import { ServiceTabs } from "./ServiceTabs";
import { StyleMotion } from "./StyleMotion";
import { StyleViewer } from "./StyleViewer";
import { Contacts, MadeWith, nameSize, pad, pageData, Pic, Stars, StickyBar, StyleDropBand, ViewTile, WaButton, Words, longText, type StylePageProps } from "./data";
import { SeasonScene } from "@/components/business/Season";

// Minimal portfolio (design/page-styles/photo-minimal.html): a white gallery wall. Swiss type,
// hairlines, numbers in Space Mono (the business's colour marks them), an index of collections
// that each open their own page, an uneven wall of photos. Neutral so photos aren't tinted.

function Head({ n, label, title, id, aside }: { n: number; label: string; title: string; id: string; aside?: React.ReactNode }) {
  return (
    <div className="pf-head">
      <p className="pf-cap" data-reveal="">
        <span className="pf-num">({pad(n)})</span> {label}
      </p>
      <h2 id={id} className="pf-h2" data-reveal="words">
        <Words text={title} />
      </h2>
      {aside && (
        <div className="pf-aside" data-reveal="">
          {aside}
        </div>
      )}
    </div>
  );
}

export function PortfolioPage(props: StylePageProps) {
  const { b, sections, book, bookProps } = props;
  const d = pageData(props);
  const order = ["portfolio", "services", "about", "reviews", "team", "faqs", "visit"].filter((k) => (k === "visit" ? sections.has("location") || d.hours.length > 0 : sections.has(k as never)));
  const n = (k: string) => order.indexOf(k) + 1;

  return (
    <div id="biz" data-theme="light" className="st st-portfolio" style={d.style}>
      <StyleMotion />
      <StyleViewer cls="pf" />

      <header className="pf-top">
        <a href="#top" className="pf-brand">
          {b.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={b.logoUrl} alt="" className="pf-logo" />
          )}
          <span>{b.name}</span>
        </a>
        <nav aria-label={b.name} className="pf-links">
          {d.nav.map(([l, h], i) => (
            <a key={h} href={h}>
              <span className="pf-num">{pad(i + 1)}</span> {l}
            </a>
          ))}
        </nav>
        {book && (
          <a {...bookProps} className="pf-book">
            Book <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        )}
      </header>

      {/* 1. The opening: the name across the page, a line, then the photo uncovering itself. */}
      <section id="top" className="pf-hero pf-wrap" aria-labelledby="pf-name">
        <SeasonScene look="portfolio" />
        <p className="pf-cap pf-in" style={{ "--d": 0 } as React.CSSProperties}>
          <span>{b.category}</span>
          <span>{d.where}</span>
        </p>
        <h1 id="pf-name" className="pf-h1" style={{ fontSize: nameSize(b.name, { fill: 92, max: 230, em: 0.52, vw: 22 }) }}>
          <Words text={b.name} />
        </h1>
        <div className="pf-line pf-in" style={{ "--d": 4 } as React.CSSProperties}>
          <p className="pf-intro">{d.intro}</p>
          <div className="pf-line-r">
            {(d.rating || (b.verified || b.idChecked)) && (
              <div className="pf-meta">
                {d.rating && (
                  <span>
                    <Stars n={b.rating!} /> {d.rating.value} · {d.rating.label}
                  </span>
                )}
                {(b.verified || b.idChecked) && (
                  <VerifiedSeal id="pf-verified" name={b.name} idChecked={b.idChecked} />
                )}
              </div>
            )}
            {book && (
              <a {...bookProps} className="pf-cta-link">
                Book an appointment <ArrowRight size={18} aria-hidden="true" />
              </a>
            )}
            <WaButton href={d.waHref} cls="pf-wa" />
          </div>
        </div>
        {d.hero && (
          <figure className="pf-hero-fig">
            <span className="pf-hero-img">
              <Pic url={d.hero} sizes="(min-width: 1200px) 1200px, 100vw" focal={d.heroPos} eager par={0.06} />
            </span>
            <figcaption>
              <span className="pf-num">Fig. 01</span> {b.name}, {d.where}
            </figcaption>
          </figure>
        )}
      </section>

      <div className="pf-wrap">
        <StyleDropBand cls="pf" b={b} live={props.live} next={props.next} fromCard={props.fromCard} />
      </div>

      {/* 2. The work: the index of collections (each its own page), then the wall. */}
      {sections.has("portfolio") && (
        <section className="pf-sec pf-wrap" id="work" aria-labelledby="work-h">
          <Head
            n={n("portfolio")}
            label="Portfolio"
            title={d.collections.length ? "Index" : "Selected work"}
            id="work-h"
            aside={d.collections.length > 0 ? <p>{d.collections.length} {d.collections.length === 1 ? "collection" : "collections"}. Each opens on its own page, with a link to share.</p> : undefined}
          />
          {d.collections.length > 0 && (
            <ol className="pf-index">
              {d.collections.map((c, i) => (
                <li key={c.id} data-reveal="" style={{ "--i": i % 4 } as React.CSSProperties}>
                  <Link href={c.href} className="pf-row">
                    <span className="pf-num">{pad(i + 1)}</span>
                    <span className="pf-row-name">{c.name}</span>
                    <span className="pf-row-line">{c.line}</span>
                    <span className="pf-row-img" aria-hidden="true">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.cover.thumbUrl} alt="" loading="lazy" decoding="async" />
                    </span>
                    <ArrowUpRight className="pf-row-go" size={22} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          )}
          {d.rest.length > 0 && (
            <>
              {d.collections.length > 0 && (
                <p className="pf-cap pf-more-h" data-reveal="">
                  More work
                </p>
              )}
              <div className="pf-wall">
                {d.rest.map((p, i) => (
                  <figure key={p.id} className={`pf-w pf-w${i % 6}`} data-reveal="">
                    <ViewTile p={p} set="work" sizes="(min-width: 900px) 40vw, 100vw" label={`${i + 1} of ${d.rest.length}`} className="pf-tile" />
                    <figcaption>
                      <span>{p.caption ?? ""}</span>
                      <span className="pf-num">{pad(i + 1)}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* 3. Services: a price list with photos. */}
      {sections.has("services") && (
        <section className="pf-sec pf-wrap" id="services" aria-labelledby="services-h">
          <Head n={n("services")} label="Services" title="Our services" id="services-h" aside={<p>Pick a service and a free time.{d.services.some((s) => s.depositLine) ? " A deposit holds it; the rest is paid on the day." : ""}</p>} />
          <ServiceTabs cls="pf" groups={d.tabs} counts={d.groups.map((g) => g.items.length)}>
            {d.groups.map((g) => (
              <div key={g.name || "all"} data-group={g.name}>
                {d.tabs.length > 0 && (
                  <h3 className="pf-group-h" data-reveal="">
                    {g.name}
                    <span className="pf-num">{pad(g.items.length)}</span>
                  </h3>
                )}
                <ul className="pf-svcs">
                  {g.items.map((s) => {
                    const Tag = s.linkProps ? "a" : "div";
                    return (
                      <li key={s.key} data-reveal="">
                        <Tag {...(s.linkProps ?? {})} className="pf-svc">
                          <span className="pf-svc-img">{s.img ? <Pic url={s.img.url} focal={s.img.focal} tone={"tone" in s.img ? s.img.tone : undefined} sizes="(min-width: 900px) 200px, 30vw" /> : <span className="pf-num">{d.initials}</span>}</span>
                          <span className="pf-svc-t">
                            <span className="pf-svc-name">{s.name}</span>
                            {s.description && <span className="pf-svc-about">{s.description}</span>}
                            <span className="pf-svc-meta">
                              {[s.duration, s.depositLine].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          <span className="pf-svc-price">{s.price}</span>
                          {s.linkProps && (
                            <span className="pf-svc-book">
                              {s.action} <ArrowUpRight size={15} aria-hidden="true" />
                              <span className="sr-only"> {s.name}</span>
                            </span>
                          )}
                        </Tag>
                          {s.budget && <BudgetAsk service={s.budget} />}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </ServiceTabs>
          {props.packages}
          {d.rules.length > 0 && (
            <ol className="pf-rules" data-reveal="">
              {d.rules.map((r, i) => (
                <li key={r}>
                  <span className="pf-num">{pad(i + 1)}</span>
                  {r}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {/* 4. About */}
      {sections.has("about") && (
        <section className="pf-sec pf-wrap pf-about" id="about" aria-labelledby="about-h">
          <div>
            <p className="pf-cap" data-reveal="">
              <span className="pf-num">({pad(n("about"))})</span> About
            </p>
            <h2 id="about-h" className="pf-statement" data-reveal="words">
              <Words text={d.statement} />
            </h2>
            <p className="pf-body" data-reveal="" data-long={longText(b.about) || undefined}>
              {b.about}
            </p>
          </div>
          {(d.page.aboutImageUrl || d.photos[1]) && (
            <figure className="pf-about-fig" data-reveal="img">
              <Pic url={d.page.aboutImageUrl ?? d.photos[1].url} sizes="(min-width: 900px) 40vw, 100vw" par={0.06} />
            </figure>
          )}
        </section>
      )}

      {/* 5. Reviews */}
      {sections.has("reviews") && d.reviews.length > 0 && (
        <section className="pf-sec pf-wrap" id="reviews" aria-labelledby="reviews-h">
          <Head n={n("reviews")} label="Reviews" title="Kind words" id="reviews-h" aside={d.rating ? <p>{d.rating.value} from {d.rating.label}. Every review is from a real visit.</p> : undefined} />
          <ol className="pf-quotes">
            {d.reviews.map((r, i) => (
              <li key={r.id} data-reveal="">
                <span className="pf-num">{pad(i + 1)}</span>
                <blockquote>
                  <p>{r.text ? <>&ldquo;{r.text}&rdquo;</> : `${r.rating} out of 5`}</p>
                  <footer>
                    {r.name} · <Stars n={r.rating} />
                  </footer>
                </blockquote>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* 6. Team */}
      {d.team.length > 0 && (
        <section className="pf-sec pf-wrap" id="team" aria-labelledby="team-h">
          <Head n={n("team")} label="The team" title="The people" id="team-h" />
          <ul className="pf-team">
            {d.team.map((t, i) => (
              <li key={t.id} data-reveal="" style={{ "--i": i % 4 } as React.CSSProperties}>
                <span className="pf-team-img">{t.photoUrl ? <Pic url={t.photoUrl} sizes="(min-width: 900px) 22vw, 45vw" /> : <span>{t.name.trim().charAt(0)}</span>}</span>
                <b>{t.name}</b>
                {t.role && <small>{t.role}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 7. The owner's own words */}
      {d.text && (
        <section className="pf-sec pf-wrap" aria-labelledby="more-h">
            <OwnWords
              reveal={{ "data-reveal": "" }}
              body={d.text.body}
              head={
                <>
                  <p className="pf-cap" data-reveal="">A note from us</p>
                  <h2 id="more-h" className="pf-h2" data-reveal="words">
                    <Words text={d.text.title} />
                  </h2>
                </>
              }
            />
        </section>
      )}

      {/* 8. FAQs */}
      {d.faqs.length > 0 && (
        <section className="pf-sec pf-wrap" id="faqs" aria-labelledby="faqs-h">
          <Head n={n("faqs")} label="FAQs" title="Good questions" id="faqs-h" />
          <div className="pf-qs">
            {d.faqs.map((f, i) => (
              <details key={f.id} data-reveal="">
                <summary>
                  <span className="pf-num">{pad(i + 1)}</span>
                  <span>{f.q}</span>
                  <i aria-hidden="true" />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* 9. Visit */}
      {(sections.has("location") || d.hours.length > 0) && (
        <section className="pf-sec pf-wrap" id="visit" aria-labelledby="visit-h">
          <Head n={n("visit")} label="Visit" title={sections.has("location") ? "Come say hi" : "When we work"} id="visit-h" />
          <div className="pf-visit" data-reveal="">
            <div>
              <p className="pf-cap">Where</p>
              <p className="pf-addr">
                {sections.has("location") ? (
                  <>
                    {d.address && <span>{d.address}</span>}
                    <span>{d.loc}</span>
                  </>
                ) : (
                  <span>{d.whereLine}</span>
                )}
              </p>
              {sections.has("location") && (
                <a href={d.mapsHref} target="_blank" rel="noopener noreferrer" className="pf-cta-link pf-small">
                  Directions <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              )}
            </div>
            {d.hours.length > 0 && (
              <div>
                <p className="pf-cap">Hours</p>
                <dl className="pf-hours">
                  {d.hours.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <div>
              <p className="pf-cap">Contact</p>
              <div className="pf-contacts">
                <Contacts d={d} cls="pf-contact" />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 10. The last word: one big line that books. */}
      <section className="pf-end pf-wrap" aria-labelledby="cta-h">
        <p className="pf-cap" data-reveal="">
          {b.name}
        </p>
        {book ? (
          <a {...bookProps} className="pf-end-link" id="cta-h">
            <span data-reveal="words">
              <Words text="Book your visit" />
            </span>
            <ArrowRight className="pf-end-arrow" aria-hidden="true" />
          </a>
        ) : (
          <h2 id="cta-h" className="pf-end-link" data-reveal="words">
            <Words text="Say hello" />
          </h2>
        )}
        <WaButton href={d.waHref} cls="pf-wa pf-wa-end" />
      </section>

      <footer className="pf-foot pf-wrap">
        <span>
          © {b.name} · {d.where}
        </span>
        {!hasPlus(b) && <MadeWith className="pf-made" />}
      </footer>

      <StickyBar cls="pf" book={book} bookProps={bookProps} wa={d.waHref} />
    </div>
  );
}
