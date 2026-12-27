import { OwnWords } from "@/components/business/OwnWords";
import { BudgetAsk } from "../BudgetAsk";
import "./styles.css";
import "./luxe.css";
import { ArrowRight, ArrowUpRight, Clock, MapPin } from "lucide-react";
import Link from "next/link";
import { VerifiedSeal } from "@/components/business/VerifiedSeal";
import { hasPlus } from "@/lib/plus";
import { ServiceTabs } from "./ServiceTabs";
import { StyleMotion } from "./StyleMotion";
import { StyleViewer } from "./StyleViewer";
import { Contacts, MadeWith, nameSize, pad, pageData, Pic, Stars, StickyBar, StyleDropBand, ViewTile, WaButton, Words, longText, type StylePageProps } from "./data";
import { SeasonScene } from "@/components/business/Season";

// Luxe (design/page-styles/beauty-luxe.html): dark and rich, like a hotel spa or a couture house.
// A full-screen opening that settles, the name in light Fraunces, numbered chapters, services as a
// printed list with their photos, collections as tall cards that open their own pages.

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

function Chapter({ n, children }: { n: number; children: string }) {
  return (
    <p className="lx-chap" data-reveal="">
      <span>{ROMAN[n - 1]}</span>
      <i aria-hidden="true" />
      {children}
    </p>
  );
}

export function LuxePage(props: StylePageProps) {
  const { b, sections, book, bookProps } = props;
  const d = pageData(props);
  const order = ["about", "services", "portfolio", "reviews", "team", "faqs", "visit"].filter((k) => (k === "visit" ? sections.has("location") || d.hours.length > 0 : sections.has(k as never)));
  const n = (k: string) => order.indexOf(k) + 1;
  const marquee = d.tabs.length ? d.tabs : d.services.slice(0, 6).map((s) => s.name);

  return (
    <div id="biz" data-theme="light" className="st st-luxe" style={d.style}>
      <StyleMotion />
      <StyleViewer cls="lx" />
      <i className="lx-progress" data-st-progress aria-hidden="true" />

      <header className="lx-nav">
        <a href="#top" className="lx-mark">
          <span className="lx-logo">
            {b.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.logoUrl} alt="" />
            ) : (
              d.initials
            )}
          </span>
          <span className="lx-name">{b.name}</span>
        </a>
        <nav aria-label={b.name} className="lx-links">
          {d.nav.map(([l, h]) => (
            <a key={h} href={h}>
              {l}
            </a>
          ))}
        </nav>
        {book && (
          <a {...bookProps} className="lx-pill">
            Book
          </a>
        )}
      </header>

      {/* 1. The opening: the photo settles, the name rises, a line draws under it. */}
      <section id="top" className="lx-hero" aria-labelledby="lx-name">
        <SeasonScene look="luxe" />
        <div className="lx-hero-media">
          {d.hero ? <Pic url={d.hero} sizes="100vw" focal={d.heroPos} eager par={0.18} className="lx-hero-img" /> : <div className="lx-hero-img lx-blank" />}
        </div>
        <div className="lx-hero-shade" aria-hidden="true" />
        <div className="lx-wrap lx-hero-in">
          <p className="lx-eyebrow lx-in" style={{ "--d": 1 } as React.CSSProperties}>
            {b.category} <span aria-hidden="true">·</span> {d.where}
          </p>
          <h1 id="lx-name" className="lx-h1" style={{ fontSize: nameSize(b.name, { fill: 88, max: 168, em: 0.48, vw: 19 }) }}>
            <Words text={b.name} start={2} />
          </h1>
          <i className="lx-rule" aria-hidden="true" />
          <p className="lx-lede lx-in" style={{ "--d": 6 } as React.CSSProperties}>
            {d.intro}
          </p>
          {((b.verified || b.idChecked) || d.rating) && (
            <div className="lx-meta lx-in" style={{ "--d": 7 } as React.CSSProperties}>
              {d.rating && (
                <span>
                  <Stars n={b.rating!} /> <b>{d.rating.value}</b> · {d.rating.label}
                </span>
              )}
              {(b.verified || b.idChecked) && (
                <VerifiedSeal id="lx-verified" name={b.name} idChecked={b.idChecked} className="vs-glass" />
              )}
            </div>
          )}
          <div className="lx-row lx-in" style={{ "--d": 8 } as React.CSSProperties}>
            {book && (
              <a {...bookProps} className="lx-btn lx-btn-solid">
                Book an appointment <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            )}
            <WaButton href={d.waHref} cls="lx-btn lx-btn-ghost" />
            {sections.has("portfolio") && (
              <a href="#work" className="lx-btn lx-btn-ghost">
                See the work
              </a>
            )}
          </div>
        </div>
        <span className="lx-scroll" aria-hidden="true">
          <i />
        </span>
      </section>

      <StyleDropBand cls="lx" b={b} live={props.live} next={props.next} fromCard={props.fromCard} />

      {/* 2. About */}
      {sections.has("about") && (
        <section className="lx-sec" id="about" aria-labelledby="about-h">
          <div className="lx-wrap lx-about">
            <div>
              <Chapter n={n("about")}>About us</Chapter>
              <h2 id="about-h" className="lx-statement" data-reveal="words">
                <Words text={d.statement} />
              </h2>
              <p className="lx-body" data-reveal="" data-long={longText(b.about) || undefined}>
                {b.about}
              </p>
              {sections.has("services") && (
                <a href="#services" className="lx-link" data-reveal="">
                  See our services <ArrowRight size={16} aria-hidden="true" />
                </a>
              )}
            </div>
            {(d.page.aboutImageUrl || d.photos[1]) && (
              <div className="lx-arch" data-reveal="img">
                <Pic url={d.page.aboutImageUrl ?? d.photos[1].url} sizes="(min-width: 900px) 40vw, 90vw" par={0.08} />
              </div>
            )}
          </div>
        </section>
      )}

      {marquee.length > 1 && (
        <div className="lx-marq" aria-hidden="true">
          <div className="lx-marq-track">
            {[0, 1].map((k) => (
              <span key={k}>
                {marquee.map((m) => (
                  <span key={m}>
                    {m} <i>✦</i>{" "}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 3. Services: groups as tabs, each service with its photo. */}
      {sections.has("services") && (
        <section className="lx-sec lx-alt" id="services" aria-labelledby="services-h">
          <div className="lx-wrap">
            <div className="lx-head">
              <div>
                <Chapter n={n("services")}>What we offer</Chapter>
                <h2 id="services-h" className="lx-h2" data-reveal="words">
                  <Words text="Our services" />
                </h2>
              </div>
              <p className="lx-aside" data-reveal="">
                Tap a service to pick a time and book it.
              </p>
            </div>
            <ServiceTabs cls="lx" groups={d.tabs} counts={d.groups.map((g) => g.items.length)}>
              {d.groups.map((g) => (
                <div key={g.name || "all"} data-group={g.name} className="lx-group">
                  {d.tabs.length > 0 && (
                    <h3 className="lx-group-h" data-reveal="">
                      <em>{g.name}</em>
                      <span>{pad(g.items.length)}</span>
                    </h3>
                  )}
                  <ul className="lx-svcs">
                    {g.items.map((s) => {
                      const Tag = s.linkProps ? "a" : "div";
                      return (
                        <li key={s.key} data-reveal="">
                          <Tag {...(s.linkProps ?? {})} className="lx-svc">
                            <span className="lx-svc-img">
                              {s.img ? <Pic url={s.img.url} focal={s.img.focal} tone={"tone" in s.img ? s.img.tone : undefined} sizes="(min-width: 900px) 180px, 110px" /> : <span className="lx-mono">{d.initials}</span>}
                            </span>
                            <span className="lx-svc-t">
                              <span className="lx-svc-top">
                                <span className="lx-svc-name">{s.name}</span>
                                <span className="lx-dots" aria-hidden="true" />
                                <span className="lx-svc-price">{s.price}</span>
                              </span>
                              {s.description && <span className="lx-svc-about">{s.description}</span>}
                              <span className="lx-svc-meta">
                                {s.duration && (
                                  <span>
                                    <Clock size={12} aria-hidden="true" /> {s.duration}
                                  </span>
                                )}
                                {s.depositLine && <span>{s.depositLine}</span>}
                                {s.linkProps && (
                                  <span className="lx-svc-book">
                                    {s.action} <ArrowUpRight size={14} aria-hidden="true" />
                                    <span className="sr-only"> {s.name}</span>
                                  </span>
                                )}
                              </span>
                            </span>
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
              <div className="lx-rules" data-reveal="">
                <p className="lx-eyebrow">Before you book</p>
                <ul>
                  {d.rules.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. Portfolio: collections (each its own page), then the rest. */}
      {sections.has("portfolio") && (
        <section className="lx-sec" id="work" aria-labelledby="work-h">
          <div className="lx-wrap">
            <div className="lx-head">
              <div>
                <Chapter n={n("portfolio")}>Portfolio</Chapter>
                <h2 id="work-h" className="lx-h2" data-reveal="words">
                  <Words text="Our work" />
                </h2>
              </div>
              {d.collections.length > 0 && (
                <p className="lx-aside" data-reveal="">
                  {d.collections.length} {d.collections.length === 1 ? "collection" : "collections"}, each with its own page to share.
                </p>
              )}
            </div>
          </div>
          {d.collections.length > 0 && (
            <ul className="lx-colls">
              {d.collections.map((c, i) => (
                <li key={c.id} data-reveal="" style={{ "--i": i % 3 } as React.CSSProperties}>
                  <Link href={c.href} className="lx-coll">
                    <span className="lx-coll-img">
                      <Pic url={c.cover.kind === "video" ? c.cover.thumbUrl : c.cover.url} tone={c.cover.tone} sizes="(min-width: 900px) 34vw, 80vw" />
                    </span>
                    <span className="lx-coll-cap">
                      <span className="lx-coll-n">{ROMAN[i] ?? pad(i + 1)}</span>
                      <span className="lx-coll-name">{c.name}</span>
                      <span className="lx-coll-line">{c.line}</span>
                      <span className="lx-coll-go">
                        View the collection <ArrowRight size={15} aria-hidden="true" />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {d.rest.length > 0 && (
            <div className="lx-wrap">
              {d.collections.length > 0 && (
                <p className="lx-eyebrow lx-more-h" data-reveal="">
                  More work
                </p>
              )}
              <div className="lx-masonry">
                {d.rest.map((p, i) => (
                  <ViewTile key={p.id} p={p} set="work" sizes="(min-width: 900px) 30vw, 50vw" label={`${i + 1} of ${d.rest.length}`} className="lx-tile">
                    {p.caption && <span className="lx-tile-cap">{p.caption}</span>}
                  </ViewTile>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 5. Reviews */}
      {sections.has("reviews") && d.reviews.length > 0 && (
        <section className="lx-sec lx-alt" id="reviews" aria-labelledby="reviews-h">
          <div className="lx-wrap">
            <Chapter n={n("reviews")}>Reviews</Chapter>
            <div className="lx-score" data-reveal="">
              {d.rating && <span className="lx-score-n">{d.rating.value}</span>}
              <div>
                <h2 id="reviews-h" className="lx-h3">
                  Kind words
                </h2>
                {d.rating && (
                  <p className="lx-aside">
                    <Stars n={b.rating!} /> {d.rating.label} · every review is from a real visit
                  </p>
                )}
              </div>
            </div>
          </div>
          <ul className="lx-quotes">
            {d.reviews.map((r, i) => (
              <li key={r.id} data-reveal="" style={{ "--i": i % 3 } as React.CSSProperties}>
                <Stars n={r.rating} />
                {r.text ? <p className="lx-quote">&ldquo;{r.text}&rdquo;</p> : <p className="lx-quote lx-quote-quiet">{r.rating} out of 5</p>}
                <p className="lx-who">
                  {r.name}
                  <span>{r.fromBooking ? r.dropName : "Came in"}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 6. Team */}
      {d.team.length > 0 && (
        <section className="lx-sec" id="team" aria-labelledby="team-h">
          <div className="lx-wrap">
            <Chapter n={n("team")}>The team</Chapter>
            <h2 id="team-h" className="lx-h2" data-reveal="words">
              <Words text="Meet the people" />
            </h2>
            <ul className="lx-team">
              {d.team.map((t, i) => (
                <li key={t.id} data-reveal="" style={{ "--i": i % 4 } as React.CSSProperties}>
                  <span className="lx-arch lx-arch-sm">{t.photoUrl ? <Pic url={t.photoUrl} sizes="(min-width: 900px) 22vw, 45vw" /> : <span className="lx-mono">{t.name.trim().charAt(0)}</span>}</span>
                  <b>{t.name}</b>
                  {t.role && <span>{t.role}</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 7. The owner's own words */}
      {d.text && (
        <section className="lx-sec lx-alt" aria-labelledby="more-h">
          <div className="lx-wrap">
            <OwnWords
              reveal={{ "data-reveal": "" }}
              body={d.text.body}
              head={
                <>
                  <p className="lx-eyebrow" data-reveal="">A note from us</p>
                  <h2 id="more-h" className="lx-h2" data-reveal="words">
                    <Words text={d.text.title} />
                  </h2>
                </>
              }
            />
          </div>
        </section>
      )}

      {/* 8. FAQs */}
      {d.faqs.length > 0 && (
        <section className="lx-sec" id="faqs" aria-labelledby="faqs-h">
          <div className="lx-wrap lx-faq">
            <div>
              <Chapter n={n("faqs")}>FAQs</Chapter>
              <h2 id="faqs-h" className="lx-h2" data-reveal="words">
                <Words text="Good questions" />
              </h2>
            </div>
            <div className="lx-qs">
              {d.faqs.map((f) => (
                <details key={f.id} data-reveal="">
                  <summary>
                    {f.q}
                    <i aria-hidden="true" />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 9. Visit: where and when */}
      {(sections.has("location") || d.hours.length > 0) && (
        <section className="lx-sec lx-alt" id="visit" aria-labelledby="visit-h">
          <div className="lx-wrap lx-visit">
            <div>
              <Chapter n={n("visit")}>Visit us</Chapter>
              <h2 id="visit-h" className="lx-h2" data-reveal="words">
                <Words text={sections.has("location") ? "Come say hi" : "When we work"} />
              </h2>
              {sections.has("location") ? (
                <div data-reveal="">
                  <p className="lx-addr">
                    {d.address && <span>{d.address}</span>}
                    <span>{d.loc}</span>
                  </p>
                  <a href={d.mapsHref} target="_blank" rel="noopener noreferrer" className="lx-link">
                    <MapPin size={15} aria-hidden="true" /> Directions <ArrowUpRight size={15} aria-hidden="true" />
                  </a>
                </div>
              ) : (
                <p className="lx-addr" data-reveal="">
                  <span>{d.whereLine}</span>
                </p>
              )}
            </div>
            {d.hours.length > 0 && (
              <dl className="lx-hours" data-reveal="">
                {d.hours.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd data-closed={v === "Closed" || undefined}>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>
      )}

      {/* 10. The last word: the photo again, dimmed, and Book. */}
      <section className="lx-cta" aria-labelledby="cta-h">
        <div className="lx-cta-media">{d.hero && <Pic url={d.hero} sizes="100vw" focal={d.heroPos} par={0.14} />}</div>
        <div className="lx-cta-shade" aria-hidden="true" />
        <div className="lx-wrap lx-cta-in">
          <p className="lx-eyebrow" data-reveal="">
            {b.name}
          </p>
          <h2 id="cta-h" className="lx-cta-h" data-reveal="words">
            <Words text="Book your visit" />
          </h2>
          <div className="lx-row lx-row-c" data-reveal="">
            {book && (
              <a {...bookProps} className="lx-btn lx-btn-solid">
                {props.sheet ? "Book a time" : "Book an appointment"} <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            )}
            <Contacts d={d} cls="lx-btn lx-btn-ghost" />
          </div>
        </div>
      </section>

      <footer className="lx-foot">
        <p className="lx-foot-name">{b.name}</p>
        <p>
          © {b.name} · {d.where}
        </p>
        {!hasPlus(b) && <MadeWith className="lx-made" />}
      </footer>

      <StickyBar cls="lx" book={book} bookProps={bookProps} wa={d.waHref} />
    </div>
  );
}
