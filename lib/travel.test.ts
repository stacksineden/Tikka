import { describe, expect, it } from "vitest";
import { cleanZone, feeWords, reachFromZones, startZones, zoneFee, zoneOptions, zonesFromRow, zonesOf, zonesToRow } from "./travel";

const lagos = { city: "Lagos", state: "Lagos", travelFee: 5000 };

describe("travel zones", () => {
  it("keeps what an old reach allowed", () => {
    expect(zonesOf({ ...lagos, travelReach: "city" })).toEqual({ state: null, far: false, abroad: false });
    expect(zonesOf({ ...lagos, travelReach: "state" })).toEqual({ state: 5000, far: false, abroad: false });
    expect(zonesOf({ ...lagos, travelReach: "nigeria" })).toEqual({ state: 5000, far: true, abroad: false });
  });

  it("gives each zone's fee, agreed or not offered", () => {
    const b = { ...lagos, travelZones: { state: 15000, far: true, abroad: false } };
    expect(zoneFee(b, "city")).toBe(5000);
    expect(zoneFee(b, "state")).toBe(15000);
    expect(zoneFee(b, "far")).toBe("agree");
    expect(zoneFee(b, "abroad")).toBeNull();
  });

  it("lists the zones a customer can pick, in words", () => {
    const opts = zoneOptions({ ...lagos, travelZones: { state: 15000, far: true, abroad: true } });
    expect(opts.map((o) => o.label)).toEqual(["In Lagos", "Elsewhere in Lagos State", "Another state", "Outside Nigeria"]);
    expect(zoneOptions({ city: "Abuja", state: "FCT", travelFee: 0, travelZones: { state: null, far: false, abroad: false } }).map((o) => o.label)).toEqual(["In Abuja"]);
    expect(zoneOptions({ city: "Abuja", state: "FCT", travelZones: { state: 0, far: false, abroad: false } })[1].label).toBe("Elsewhere in the FCT");
  });

  it("works out the reach search reads", () => {
    expect(reachFromZones({ state: null, far: false, abroad: false })).toBe("city");
    expect(reachFromZones({ state: 0, far: false, abroad: false })).toBe("state");
    expect(reachFromZones({ state: null, far: false, abroad: true })).toBe("nigeria");
  });

  it("words fees and starts from typical ones", () => {
    expect(feeWords(5000)).toBe("+₦5,000");
    expect(feeWords(0)).toBe("No travel fee");
    expect(feeWords("agree")).toBe("Travel agreed with you");
    expect(startZones(5000)).toEqual({ state: 15000, far: true, abroad: false });
    expect(startZones(0).state).toBe(5000);
  });

  it("cleans zones from the browser and round-trips the row", () => {
    expect(cleanZone("far")).toBe("far");
    expect(cleanZone("moon")).toBeUndefined();
    const z = { state: 15000, far: true, abroad: false };
    expect(zonesFromRow(zonesToRow(z))).toEqual(z);
    expect(zonesFromRow({ state_kobo: null })).toEqual({ state: null, far: false, abroad: false });
  });
});
