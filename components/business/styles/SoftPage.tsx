import { OwnWords } from "@/components/business/OwnWords";
import { BudgetAsk } from "../BudgetAsk";
import "./styles.css";
import "./soft.css";
import { ArrowRight, ArrowUpRight, Clock, MapPin, Star } from "lucide-react";
import Link from "next/link";
import { VerifiedSeal } from "@/components/business/VerifiedSeal";
import { hasPlus } from "@/lib/plus";
import { ServiceTabs } from "./ServiceTabs";
import { StyleMotion } from "./StyleMotion";
import { StyleViewer } from "./StyleViewer";
import { Contacts, MadeWith, nameSize, pageData, Pic, Stars, StickyBar, StyleDropBand, ViewTile, WaButton, Words, longText, type StylePageProps } from "./data";
import { SeasonScene } from "@/components/business/Season";

// Soft studio (design/page-styles/beauty-soft.html): light, airy and rounded, for nails, lashes and
// brows. The business colour as a soft tint, a floating bar, a rounded photo with stickers that
// drift, service cards with their photos, collections as albums that fan open.

function Label({ children }: { children: string }) {
  return (
    <p className="sf-label" data-reveal="">
      <i aria-hidden="true" />
      {children}
    </p>
  );
}

export function SoftPage(props: StylePageProps) {
  const { b, sections, book, bookProps } = props;
  const d = pageData(props);
  const today = d.hours[0]?.[1];
  const fan = [d.page.aboutImageUrl, ...d.photos.map((p) => p.url)].filter((u): u is string => !!u && u !== d.hero).slice(0, 3);
  const first = d.services.find((s) => s.price !== "Price on request" && s.action === "Book");

  return (
    <div id="biz" data-theme="light" className="st st-soft" style={d.style}>
      <StyleMotion />
      <StyleViewer cls="sf" />

      <header className="sf-nav">
        <a href="#top" className="sf-mark">
          <span className="sf-logo">
            {b.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.logoUrl} alt="" />
            ) : (
              d.initials
            )}
          </span>
          <span className="sf-name">{b.name}</span>
        </a>
        <nav aria-label={b.name} className="sf-links">
          {d.nav.map(([l, h]) => (
            <a key={h} href={h}>
              {l}
            </a>
          ))}
        </nav>
        {book && (
          <a {...bookProps} className="sf-pill">
            Book
          </a>
        )}
      </header>

      {/* 1. The opening: a rounded photo, the words on a deep shade, stickers drifting. */}
      <section id="top" className="sf-hero" aria-labelledby="sf-name">
        <div className="sf-hero-card">
          <div className="sf-hero-media">{d.hero ? <Pic url={d.hero} sizes="100vw" focal={d.heroPos} eager par={0.12} /> : <div className="sf-blank" />}</div>
          <div className="sf-hero-shade" aria-hidden="true" />
          <SeasonScene look="soft" />
          <div className="sf-hero-in">
            <div className="sf-chips sf-in" style={{ "--d": 0 } as React.CSSProperties}>
              {today && today !== "Closed" && (
                <span className="sf-chip">
                  <i className="sf-dot" aria-hidden="true" /> Open {today}
                </span>
              )}
              {d.rating && (
                <span className="sf-chip">
                  <Star size={13} className="sf-star" aria-hidden="true" /> <b>{d.rating.value}</b> · {d.rating.label}
                </span>
              )}
              {(b.verified || b.idChecked) && <VerifiedSeal id="sf-verified" name={b.name} idChecked={b.idChecked} className="vs-glass" />}
            </div>
            <h1 id="sf-name" className="sf-h1" style={{ fontSize: nameSize(b.name, { fill: 82, max: 150, em: 0.5, vw: 17 }) }}>
              <Words text={b.name} start={1} />
            </h1>
            <p className="sf-lede sf-in" style={{ "--d": 4 } as React.CSSProperties}>
              {d.intro}
            </p>
            <p className="sf-where sf-in" style={{ "--d": 5 } as React.CSSProperties}>
              <MapPin size={14} aria-hidden="true" /> {d.where}
            </p>
            <div className="sf-row sf-in" style={{ "--d": 6 } as React.CSSProperties}>
              {book && (
                <a {...bookProps} className="sf-btn sf-btn-light">
                  Book an appointment <ArrowUpRight size={17} aria-hidden="true" />
                </a>
              )}
              <WaButton href={d.waHref} cls="sf-btn sf-btn-glass" />
              {sections.has("services") && (
                <a href="#services" className="sf-btn sf-btn-glass">
                  Services
                </a>
              )}
            </div>
          </div>
          {first && (
            <span className="sf-sticker sf-st2" aria-hidden="true">
              <small>{first.name}</small>
              <b>{first.price}</b>
            </span>
          )}
        </div>
      </section>

      <div className="sf-wrap sf-band-wrap">
        <StyleDropBand cls="sf" b={b} live={props.live} next={props.next} fromCard={props.fromCard} />
      </div>

      {/* 2. About: the statement, the story, three photos that fan out. */}
      {sections.has("about") && (
        <section className="sf-sec" id="about" aria-labelledby="about-h">
          <div className="sf-wrap sf-about">
            <div>
              <Label>About us</Label>
              <h2 id="about-h" className="sf-h2" data-reveal="words">
                <Words text={d.statement} />
              </h2>
              <p className="sf-body" data-reveal="" data-long={longText(b.about) || undefined}>
                {b.about}
              </p>
              {sections.has("services") && (
                <a href="#services" className="sf-link" data-reveal="">
                  See our services <ArrowRight size={16} aria-hidden="true" />
                </a>
              )}
            </div>
            {fan.length > 0 && (
              <div className="sf-fan" data-reveal="" data-n={fan.length}>
                {fan.map((u, i) => (
                  <span key={u} className={`sf-fan-${i}`}>
                    <Pic url={u} sizes="(min-width: 900px) 30vw, 60vw" />
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. Services */}
      {sections.has("services") && (
        <section className="sf-sec sf-tinted" id="services" aria-labelledby="services-h">
          <div className="sf-wrap">
            <div className="sf-head">
              <Label>What we offer</Label>
              <h2 id="services-h" className="sf-h2" data-reveal="words">
                <Words text="Our services" />
              </h2>
              <p className="sf-aside" data-reveal="">
                Tap a service to pick a time and book it.
              </p>
            </div>
            <ServiceTabs cls="sf" groups={d.tabs} counts={d.groups.map((g) => g.items.length)}>
              {d.groups.map((g) => (
                <div key={g.name || "all"} data-group={g.name} className="sf-group">
                  {d.tabs.length > 0 && <h3 className="sf-group-h">{g.name}</h3>}
                  <ul className="sf-cards">
                    {g.items.map((s, i) => {
                      const Tag = s.linkProps ? "a" : "div";
                      return (
                        <li key={s.key} data-reveal="" style={{ "--i": i % 3 } as React.CSSProperties}>
                          <Tag {...(s.linkProps ?? {})} className="sf-svc">
                            <span className="sf-svc-img">
                              {s.img ? <Pic url={s.img.url} focal={s.img.focal} tone={"tone" in s.img ? s.img.tone : undefined} sizes="(min-width: 900px) 30vw, (min-width: 600px) 45vw, 90vw" /> : <span className="sf-mono">{d.initials}</span>}
                              {s.duration && (
                                <span className="sf-svc-time">
                                  <Clock size={12} aria-hidden="true" /> {s.duration}
                                </span>
                              )}
                            </span>
                            <span className="sf-svc-name">{s.name}</span>
                            {s.description && <span className="sf-svc-about">{s.description}</span>}
                            <span className="sf-svc-foot">
                              <span className="sf-svc-price">
                                <b>{s.price}</b>
                                {s.depositLine && <small>{s.depositLine}</small>}
                              </span>
                              {s.linkProps && (
                                <span className="sf-svc-book" aria-hidden="true">
                                  <ArrowUpRight size={18} />
                                </span>
                              )}
                              {s.linkProps && <span className="sr-only">{s.action} {s.name}</span>}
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
              <div className="sf-rules" data-reveal="">
                <b>Before you book</b>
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

      {/* 4. Portfolio: albums that fan open (each its own page), then the rest as a bento. */}
      {sections.has("portfolio") && (
        <section className="sf-sec" id="work" aria-labelledby="work-h">
          <div className="sf-wrap">
            <div className="sf-head">
              <Label>Portfolio</Label>
              <h2 id="work-h" className="sf-h2" data-reveal="words">
                <Words text="Our work" />
              </h2>
              {d.collections.length > 0 && (
                <p className="sf-aside" data-reveal="">
                  Open an album to see it all, or share its link.
                </p>
              )}
            </div>
          </div>
          {d.collections.length > 0 && (
            <ul className="sf-albums">
              {d.collections.map((c, i) => (
                <li key={c.id} data-reveal="" style={{ "--i": i % 3 } as React.CSSProperties}>
                  <Link href={c.href} className="sf-album">
                    <span className="sf-album-stack" aria-hidden="true">
                      {c.photos
                        .filter((p) => p.id !== c.cover.id)
                        .slice(0, 2)
                        .map((p, k) => (
                          <span key={p.id} className={`sf-album-back sf-ab-${k}`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.thumbUrl} alt="" loading="lazy" decoding="async" />
                          </span>
                        ))}
                      <span className="sf-album-cover">
                        <Pic url={c.cover.kind === "video" ? c.cover.thumbUrl : c.cover.url} tone={c.cover.tone} sizes="(min-width: 900px) 30vw, 70vw" />
                      </span>
                    </span>
                    <span className="sf-album-t">
                      <span>
                        <b>{c.name}</b>
                        <small>{c.line}</small>
                      </span>
                      <span className="sf-album-go" aria-hidden="true">
                        <ArrowRight size={18} />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {d.rest.length > 0 && (
            <div className="sf-wrap">
              {d.collections.length > 0 && <h3 className="sf-group-h sf-more-h">More work</h3>}
              <div className="sf-bento">
                {d.rest.map((p, i) => (
                  <ViewTile key={p.id} p={p} set="work" sizes="(min-width: 900px) 33vw, 50vw" label={`${i + 1} of ${d.rest.length}`} className="sf-tile" />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 5. Reviews */}
      {sections.has("reviews") && d.reviews.length > 0 && (
        <section className="sf-sec sf-tinted" id="reviews" aria-labelledby="reviews-h">
          <div className="sf-wrap">
            <div className="sf-head">
              <Label>Reviews</Label>
              <h2 id="reviews-h" className="sf-h2" data-reveal="words">
                <Words text="Kind words" />
              </h2>
              {d.rating && (
                <p className="sf-aside" data-reveal="">
                  <Stars n={b.rating!} /> {d.rating.value} from {d.rating.label} · every review is from a real visit
                </p>
              )}
            </div>
          </div>
          <ul className="sf-reviews">
            {d.reviews.map((r, i) => (
              <li key={r.id} data-reveal="" style={{ "--i": i % 3 } as React.CSSProperties}>
                <Stars n={r.rating} />
                {r.text ? <p>&ldquo;{r.text}&rdquo;</p> : <p className="sf-quiet">{r.rating} out of 5</p>}
                <span className="sf-who">
                  <i aria-hidden="true">{r.name.trim().charAt(0)}</i>
                  <span>
                    <b>{r.name}</b>
                    <small>{r.fromBooking ? r.dropName : "Came in"}</small>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 6. Team */}
      {d.team.length > 0 && (
        <section className="sf-sec" id="team" aria-labelledby="team-h">
          <div className="sf-wrap">
            <div className="sf-head">
              <Label>The team</Label>
              <h2 id="team-h" className="sf-h2" data-reveal="words">
                <Words text="Meet the people" />
              </h2>
            </div>
            <ul className="sf-team">
              {d.team.map((t, i) => (
                <li key={t.id} data-reveal="" style={{ "--i": i % 4 } as React.CSSProperties}>
                  <span className="sf-face">{t.photoUrl ? <Pic url={t.photoUrl} sizes="200px" /> : t.name.trim().charAt(0)}</span>
                  <b>{t.name}</b>
                  {t.role && <small>{t.role}</small>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 7. The owner's own words */}
      {d.text && (
        <section className="sf-sec sf-sec-tight" aria-labelledby="more-h">
          <div className="sf-wrap">
            <div className="sf-note" data-reveal="">
            <OwnWords
              reveal={{ "data-reveal": "" }}
              body={d.text.body}
              head={
                <>
                  <Label>A note from us</Label>
                  <h2 id="more-h" className="sf-h2" data-reveal="words">
                    <Words text={d.text.title} />
                  </h2>
                </>
              }
            />
            </div>
          </div>
        </section>
      )}

      {/* 8, 9. FAQs and visit */}
      {(d.faqs.length > 0 || sections.has("location") || d.hours.length > 0) && (
        <section className="sf-sec" id="visit" aria-labelledby="visit-h">
          <div className="sf-wrap">
            <div className="sf-head">
              <Label>Visit us</Label>
              <h2 id="visit-h" className="sf-h2" data-reveal="words">
                <Words text={sections.has("location") ? "Come say hi" : "Good to know"} />
              </h2>
            </div>
            <div className="sf-panels">
              {d.hours.length > 0 && (
                <div className="sf-panel" data-reveal="">
                  <h3>Opening hours</h3>
                  <dl>
                    {d.hours.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd data-closed={v === "Closed" || undefined}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              <div className="sf-panel" data-reveal="" style={{ "--i": 1 } as React.CSSProperties}>
                <h3>Where</h3>
                {sections.has("location") ? (
                  <>
                    <p className="sf-addr">
                      {d.address && <span>{d.address}</span>}
                      <span>{d.loc}</span>
                    </p>
                    <a href={d.mapsHref} target="_blank" rel="noopener noreferrer" className="sf-btn sf-btn-ink">
                      <MapPin size={16} aria-hidden="true" /> Directions
                    </a>
                  </>
                ) : (
                  <p className="sf-addr">
                    <span>{d.whereLine}</span>
                  </p>
                )}
              </div>
              {d.faqs.length > 0 && (
                <div className="sf-panel sf-panel-wide" id="faqs" data-reveal="" style={{ "--i": 2 } as React.CSSProperties}>
                  <h3>Good questions</h3>
                  <div className="sf-qs">
                    {d.faqs.map((f) => (
                      <details key={f.id}>
                        <summary>
                          {f.q}
                          <i aria-hidden="true" />
                        </summary>
                        <p>{f.a}</p>
                      </details>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 10. The last word */}
      <section className="sf-sec sf-sec-tight" aria-labelledby="cta-h">
        <div className="sf-wrap">
          <div className="sf-cta">
            <i className="sf-blob sf-b1" aria-hidden="true" />
            <i className="sf-blob sf-b2" aria-hidden="true" />
            <h2 id="cta-h" className="sf-cta-h" data-reveal="words">
              <Words text="Book your visit" />
            </h2>
            <p className="sf-cta-p" data-reveal="">
              {b.name} · {d.where}
            </p>
            <div className="sf-row sf-row-c" data-reveal="">
              {book && (
                <a {...bookProps} className="sf-btn sf-btn-light">
                  {props.sheet ? "Book a time" : "Book an appointment"} <ArrowUpRight size={17} aria-hidden="true" />
                </a>
              )}
              <Contacts d={d} cls="sf-btn sf-btn-glass" />
            </div>
          </div>
        </div>
      </section>

      <footer className="sf-foot">
        <p className="sf-foot-name">{b.name}</p>
        <p>
          © {b.name} · {d.where}
        </p>
        {!hasPlus(b) && <MadeWith className="sf-made" />}
      </footer>

      <StickyBar cls="sf" book={book} bookProps={bookProps} wa={d.waHref} />
    </div>
  );
}
