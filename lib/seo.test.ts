import { describe, expect, it } from "vitest";
import { DISALLOW, organizationJsonLd, sitemapEntries } from "./seo";

describe("sitemapEntries", () => {
  const urls = sitemapEntries({
    businesses: [{ slug: "marilkay", collections: ["bridal", "shoots"] }, { slug: "divorabeauty", collections: [] }],
    caseStudies: ["arike"],
    helpGuides: ["get-paid"],
  }).map((e) => e.url);

  it("lists the homepage once, without a trailing slash", () => {
    expect(urls.filter((u) => u === "https://usetikka.com")).toHaveLength(1);
    expect(urls).not.toContain("https://usetikka.com/");
  });
  it("lists business pages and their collections", () => {
    expect(urls).toContain("https://usetikka.com/marilkay");
    expect(urls).toContain("https://usetikka.com/marilkay/work/bridal");
    expect(urls).toContain("https://usetikka.com/divorabeauty");
  });
  it("lists Studio's work and help guides", () => {
    expect(urls).toContain("https://usetikka.com/studio/work/arike");
    expect(urls).toContain("https://usetikka.com/help/get-paid");
  });
  it("leaves out pages that point elsewhere or aren't indexed", () => {
    expect(urls).not.toContain("https://usetikka.com/business");
    expect(urls.some((u) => u.includes("/search"))).toBe(false);
  });
  it("has no duplicates", () => {
    expect(new Set(urls).size).toBe(urls.length);
  });
});

describe("robots", () => {
  it("keeps private screens out and public pages in", () => {
    for (const p of ["/app", "/admin", "/api", "/bk/", "/pay/", "/l/", "/r/"]) expect(DISALLOW).toContain(p);
    for (const p of DISALLOW) expect(["/", "/find", "/studio", "/help", "/marilkay"]).not.toContain(p);
  });
});

describe("organizationJsonLd", () => {
  it("names Tikka in Nigeria at usetikka.com", () => {
    const g = organizationJsonLd()["@graph"] as Record<string, unknown>[];
    const org = g.find((x) => x["@type"] === "Organization")!;
    expect(org.name).toBe("Tikka");
    expect(org.url).toBe("https://usetikka.com");
    expect(org.alternateName).toContain("usetikka");
    expect(org.areaServed).toEqual({ "@type": "Country", name: "Nigeria" });
  });
});
