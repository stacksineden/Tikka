import { describe, expect, it } from "vitest";
import { scrubProps, scrubText, scrubUrl } from "./analytics";

describe("analytics never sends anything personal", () => {
  it("cleans customer keys, numbers, tokens and query strings out of URLs", () => {
    expect(scrubUrl("https://usetikka.com/app/leads/%2B2348031110001")).toBe("https://usetikka.com/app/leads/:customer");
    expect(scrubUrl("/app/leads/name%3Aada%20obi")).toBe("/app/leads/:customer");
    expect(scrubUrl("/app/bookings?for=%2B2348031110001&edit=1")).toBe("/app/bookings");
    expect(scrubUrl("/bk/0123456789abcdef01234567")).toBe("/bk/:token");
    expect(scrubUrl("/app/x/08031110001#top")).toBe("/app/x/:id");
    expect(scrubUrl("/app/start")).toBe("/app/start");
  });
  it("cleans text and URL properties", () => {
    expect(scrubText("Couldn't send to 0803 111 0001 or ada@x.com. Try again.")).toBe("Couldn't send to #or … Try again.");
    expect(scrubProps({ $current_url: "https://a.com/app/leads/%2B2348031110001?x=1", step: "id" })).toEqual({ $current_url: "https://a.com/app/leads/:customer", step: "id" });
  });
});
