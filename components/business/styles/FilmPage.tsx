import { OwnWords } from "@/components/business/OwnWords";
import { BudgetAsk } from "../BudgetAsk";
import "./styles.css";
import "./film.css";
import { ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import Link from "next/link";
import { VerifiedSeal } from "@/components/business/VerifiedSeal";
import { hasPlus } from "@/lib/plus";
import { ServiceTabs } from "./ServiceTabs";
import { StyleMotion } from "./StyleMotion";
import { StyleViewer } from "./StyleViewer";
import { Contacts, MadeWith, nameSize, pad, pageData, Pic, Stars, StickyBar, StyleDropBand, ViewTile, WaButton, Words, longText, type StylePageProps } from "./data";
import { SeasonScene } from "@/components/business/Season";

// Film (design/page-styles/photo-film.html): full-screen frames told in chapters, for weddings and
// events. A black screen, letterbox bars that open on arrival, a fine grain, timecodes in Space
// Mono. Each collection is a chapter with its own page; services are the scenes you can book.

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

function Slate({ children, n }: { children: string; n?: string }) {
  return (
    <p className="fm-slate" data-reveal="">
      {n && <span>{n}</span>}
      {children}
    </p>
  );
}

export function FilmPage(props: StylePageProps) {
  const { b, sections, book, bookProps } = props;
  const d = pageData(props);
  const year = new Date().getFullYear();

  return (
    <div id="biz" data-theme="light" className="st st-film" style={d.style}>
      <StyleMotion />
      <StyleViewer cls="fm" />
      <i className="fm-grain" aria-hidden="true" />

      <header className="fm-top">
        <a href="#top" className="fm-mark">
          {b.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={b.logoUrl} alt="" className="fm-logo" />
          )}
          <span>{b.name}</span>
        </a>
        <nav aria-label={b.name} className="fm-links">
          {d.nav.map(([l, h]) => (
            <a key={h} href={h}>
              {l}
            </a>
          ))}
        </nav>
        {book && (
          <a {...bookProps} className="fm-rec">
            <i aria-hidden="true" /> Book
          </a>
        )}
      </header>

      {/* 1. The opening: letterbox bars part, the title card fades up over a deep shade. */}
      <section id="top" className="fm-open" aria-labelledby="fm-name">
        <div className="fm-open-media">{d.hero ? <Pic url={d.hero} sizes="100vw" focal={d.heroPos} eager par={0.2} /> : <div className="fm-blank" />}</div>
        <div className="fm-open-shade" aria-hidden="true" />
        <SeasonScene look="film" />
        <i className="fm-lb fm-lb-t" aria-hidden="true" />
        <i className="fm-lb fm-lb-b" aria-hidden="true" />
        <div className="fm-open-in">
          <p className="fm-mono fm-in" style={{ "--d": 0 } as React.CSSProperties}>
            <span className="fm-dot" aria-hidden="true" /> {b.category} · {d.where}
          </p>
          <h1 id="fm-name" className="fm-h1" style={{ fontSize: nameSize(b.name, { fill: 86, max: 190, em: 0.5, vw: 18 }) }}>
            <Words text={b.name} start={2} />
          </h1>
          <p className="fm-lede fm-in" style={{ "--d": 6 } as React.CSSProperties}>
            {d.intro}
          </p>
          {(d.rating || (b.verified || b.idChecked)) && (
            <div className="fm-meta fm-in" style={{ "--d": 7 } as React.CSSProperties}>
              {d.rating && (
                <span>
                  <Stars n={b.rating!} /> {d.rating.value} · {d.rating.label}
                </span>
              )}
              {(b.verified || b.idChecked) && (
                <VerifiedSeal id="fm-verified" name={b.name} idChecked={b.idChecked} className="vs-glass" />
              )}
            </div>
          )}
          <div className="fm-row fm-in" style={{ "--d": 8 } as React.CSSProperties}>
            {book && (
              <a {...bookProps} className="fm-btn fm-btn-solid">
                Book an appointment <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            )}
            <WaButton href={d.waHref} cls="fm-btn fm-btn-line" />
            {sections.has("portfolio") && (
              <a href="#work" className="fm-btn fm-btn-line">
                Watch the work
              </a>
            )}
          </div>
        </div>
        <p className="fm-tc fm-mono" aria-hidden="true">
          <span>SC 01</span>
          <span>TK 01</span>
          <span>{year}</span>
        </p>
      </section>

      <StyleDropBand cls="fm" b={b} live={props.live} next={props.next} fromCard={props.fromCard} />

      {/* 2. About: a subtitle on black. */}
      {sections.has("about") && (
        <section className="fm-sec fm-about" id="about" aria-labelledby="about-h">
          <div className="fm-wrap">
            <Slate>About us</Slate>
            <h2 id="about-h" className="fm-statement" data-reveal="words">
              <Words text={d.statement} />
            </h2>
            <p className="fm-body" data-reveal="" data-long={longText(b.about) || undefined}>
              {b.about}
            </p>
          </div>
          {(d.page.aboutImageUrl || d.photos[1]) && (
            <figure className="fm-about-fig" data-reveal="img">
              <Pic url={d.page.aboutImageUrl ?? d.photos[1].url} sizes="(min-width: 900px) 50vw, 100vw" par={0.1} />
            </figure>
          )}
        </section>
      )}

      {/* 3. The work: each collection a chapter, full screen, opening its own page. */}
      {sections.has("portfolio") && (
        <section id="work" aria-labelledby="work-h" className="fm-work">
          <div className="fm-wrap fm-work-head">
            <Slate>Portfolio</Slate>
            <h2 id="work-h" className="fm-h2" data-reveal="words">
              <Words text={d.collections.length ? "The chapters" : "Our work"} />
            </h2>
          </div>
          {d.collections.map((c, i) => (
            <article key={c.id} className="fm-chapter" aria-labelledby={`ch-${c.id}`}>
              <Link href={c.href} className="fm-frame">
                <span className="fm-frame-media">
                  <Pic url={c.cover.kind === "video" ? c.cover.thumbUrl : c.cover.url} tone={c.cover.tone} sizes="100vw" par={0.14} />
                </span>
                <span className="fm-frame-shade" aria-hidden="true" />
                <span className="fm-frame-in" data-reveal="">
                  <span className="fm-mono fm-acc">Chapter {ROMAN[i] ?? i + 1}</span>
                  <span id={`ch-${c.id}`} className="fm-frame-name">
                    {c.name}
                  </span>
                  <span className="fm-mono fm-dim">{c.line}</span>
                  <span className="fm-frame-go">
                    Watch the chapter <ArrowRight size={16} aria-hidden="true" />
                  </span>
                </span>
              </Link>
              {c.photos.length > 1 && (
                <div className="fm-strip" aria-label={`From ${c.name}`}>
                  {c.photos.slice(1, 7).map((p, k) => (
                    <ViewTile key={p.id} p={p} set={`ch-${c.id}`} sizes="(min-width: 900px) 20vw, 40vw" label={`${k + 1} from ${c.name}`} className="fm-cell" />
                  ))}
                </div>
              )}
            </article>
          ))}
          {d.rest.length > 0 && (
            <div className="fm-reel-wrap">
              {d.collections.length > 0 && (
                <div className="fm-wrap">
                  <Slate>More work</Slate>
                </div>
              )}
              <div className="fm-reel">
                {d.rest.map((p, i) => (
                  <ViewTile key={p.id} p={p} set="work" sizes="(min-width: 900px) 30vw, 70vw" label={`${i + 1} of ${d.rest.length}`} className="fm-cell fm-cell-lg">
                    <span className="fm-cell-n fm-mono">{pad(i + 1)}</span>
                  </ViewTile>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. Services: the scenes you can book. */}
      {sections.has("services") && (
        <section className="fm-sec" id="services" aria-labelledby="services-h">
          <div className="fm-wrap">
            <div className="fm-head">
              <Slate>What we offer</Slate>
              <h2 id="services-h" className="fm-h2" data-reveal="words">
                <Words text="Our services" />
              </h2>
            </div>
            <ServiceTabs cls="fm" groups={d.tabs} counts={d.groups.map((g) => g.items.length)}>
              {d.groups.map((g) => (
                <div key={g.name || "all"} data-group={g.name}>
                  {d.tabs.length > 0 && <h3 className="fm-group-h fm-mono">{g.name}</h3>}
                  <ul className="fm-scenes">
                    {g.items.map((s, i) => {
                      const Tag = s.linkProps ? "a" : "div";
                      return (
                        <li key={s.key} data-reveal="">
                          <Tag {...(s.linkProps ?? {})} className="fm-scene">
                            <span className="fm-scene-img">
                              {s.img ? <Pic url={s.img.url} focal={s.img.focal} tone={"tone" in s.img ? s.img.tone : undefined} sizes="(min-width: 900px) 40vw, 100vw" /> : <span className="fm-mono fm-dim">{d.initials}</span>}
                              <span className="fm-scene-n fm-mono">Scene {pad(i + 1)}</span>
                            </span>
                            <span className="fm-scene-t">
                              <span className="fm-scene-name">{s.name}</span>
                              {s.description && <span className="fm-scene-about">{s.description}</span>}
                              <span className="fm-scene-meta fm-mono">{[s.duration, s.depositLine].filter(Boolean).join(" · ")}</span>
                              <span className="fm-scene-foot">
                                <span className="fm-scene-price">{s.price}</span>
                                {s.linkProps && (
                                  <span className="fm-scene-book">
                                    {s.action} <ArrowUpRight size={15} aria-hidden="true" />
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
            {d.rules.length > 0 && <p className="fm-rules fm-mono">{d.rules.join("  ·  ")}</p>}
          </div>
        </section>
      )}

      {/* 5. Reviews: subtitles. */}
      {sections.has("reviews") && d.reviews.length > 0 && (
        <section className="fm-sec fm-reviews" id="reviews" aria-labelledby="reviews-h">
          <div className="fm-wrap">
            <Slate>Reviews</Slate>
            <h2 id="reviews-h" className="fm-h2" data-reveal="words">
              <Words text="Kind words" />
            </h2>
            {d.rating && (
              <p className="fm-mono fm-dim fm-rating" data-reveal="">
                <Stars n={b.rating!} /> {d.rating.value} · {d.rating.label} · every review is from a real visit
              </p>
            )}
          </div>
          <ul className="fm-subs">
            {d.reviews.map((r) => (
              <li key={r.id} data-reveal="">
                <p className="fm-sub">{r.text ? <>&ldquo;{r.text}&rdquo;</> : `${r.rating} out of 5`}</p>
                <p className="fm-mono fm-dim">
                  {r.name} · <Stars n={r.rating} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 6. Team: the cast. */}
      {d.team.length > 0 && (
        <section className="fm-sec" id="team" aria-labelledby="team-h">
          <div className="fm-wrap">
            <Slate>The team</Slate>
            <h2 id="team-h" className="fm-h2" data-reveal="words">
              <Words text="The crew" />
            </h2>
            <ul className="fm-cast">
              {d.team.map((t, i) => (
                <li key={t.id} data-reveal="" style={{ "--i": i % 4 } as React.CSSProperties}>
                  <span className="fm-cast-img">{t.photoUrl ? <Pic url={t.photoUrl} sizes="(min-width: 900px) 22vw, 45vw" /> : <span>{t.name.trim().charAt(0)}</span>}</span>
                  <b>{t.name}</b>
                  {t.role && <small className="fm-mono">{t.role}</small>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 7. The owner's own words */}
      {d.text && (
        <section className="fm-sec" aria-labelledby="more-h">
          <div className="fm-wrap">
            <OwnWords
              reveal={{ "data-reveal": "" }}
              body={d.text.body}
              head={
                <>
                  <Slate>A note from us</Slate>
                  <h2 id="more-h" className="fm-statement" data-reveal="words">
                    <Words text={d.text.title} />
                  </h2>
                </>
              }
            />
          </div>
        </section>
      )}

      {/* 8, 9. The end credits: questions, where and when. */}
      {(d.faqs.length > 0 || sections.has("location") || d.hours.length > 0) && (
        <section className="fm-sec fm-credits" id="visit" aria-labelledby="visit-h">
          <div className="fm-wrap">
            <Slate>Visit us</Slate>
            <h2 id="visit-h" className="fm-h2" data-reveal="words">
              <Words text={sections.has("location") ? "Come say hi" : "Good to know"} />
            </h2>
            <div className="fm-cols">
              <div data-reveal="">
                <h3 className="fm-mono fm-acc">Where</h3>
                {sections.has("location") ? (
                  <>
                    <p className="fm-addr">
                      {d.address && <span>{d.address}</span>}
                      <span>{d.loc}</span>
                    </p>
                    <a href={d.mapsHref} target="_blank" rel="noopener noreferrer" className="fm-link">
                      <MapPin size={15} aria-hidden="true" /> Directions <ArrowUpRight size={15} aria-hidden="true" />
                    </a>
                  </>
                ) : (
                  <p className="fm-addr">
                    <span>{d.whereLine}</span>
                  </p>
                )}
              </div>
              {d.hours.length > 0 && (
                <div data-reveal="" style={{ "--i": 1 } as React.CSSProperties}>
                  <h3 className="fm-mono fm-acc">Hours</h3>
                  <dl className="fm-hours">
                    {d.hours.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              {d.faqs.length > 0 && (
                <div className="fm-cols-wide" id="faqs" data-reveal="" style={{ "--i": 2 } as React.CSSProperties}>
                  <h3 className="fm-mono fm-acc">Good questions</h3>
                  <div className="fm-qs">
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

      {/* 10. The last frame */}
      <section className="fm-end" aria-labelledby="cta-h">
        <div className="fm-end-media">{d.hero && <Pic url={d.hero} sizes="100vw" focal={d.heroPos} par={0.16} />}</div>
        <div className="fm-end-shade" aria-hidden="true" />
        <div className="fm-wrap fm-end-in">
          <p className="fm-mono fm-dim" data-reveal="">
            Fin · {b.name}
          </p>
          <h2 id="cta-h" className="fm-end-h" data-reveal="words">
            <Words text="Book your visit" />
          </h2>
          <div className="fm-row fm-row-c" data-reveal="">
            {book && (
              <a {...bookProps} className="fm-btn fm-btn-solid">
                {props.sheet ? "Check my date" : "Book an appointment"} <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            )}
            <Contacts d={d} cls="fm-btn fm-btn-line" />
          </div>
        </div>
      </section>

      <footer className="fm-foot fm-mono">
        <span>
          © {b.name} · {d.where}
        </span>
        {!hasPlus(b) && <MadeWith className="fm-made" />}
      </footer>

      <StickyBar cls="fm" book={book} bookProps={bookProps} wa={d.waHref} />
    </div>
  );
}
