import { describe, expect, it } from "vitest";
import { nearestPlaceTo } from "./nearbyPlace";

describe("nearestPlaceTo", () => {
  it.each([
    ["London", 51.52, -0.1, "london"],
    ["Belfast", 54.6, -5.93, "belfast"],
    ["Istanbul, Diyanet's place being the timetable's", 41.01, 28.97, "istanbul"],
    ["Jeddah", 21.54, 39.17, "saudi:74"],
    ["Manchester, calculated", 53.48, -2.24, "uk:2643123"],
    ["Lisburn, outside Belfast", 54.52, -6.04, "uk:2644411"],
    ["Croydon, London's though a calculated town is nearer", 51.3762, -0.0982, "london"],
    ["Romford, London's", 51.575, 0.183, "london"],
    ["Uxbridge, London's", 51.546, -0.479, "london"],
    ["Watford, inside the M25", 51.656, -0.396, "london"],
    ["Staines, inside the M25", 51.433, -0.506, "london"],
    ["Potters Bar, just outside it", 51.698, -0.183, "uk:2639970"],
    ["St Albans, outside it", 51.75, -0.34, "uk:2638867"],
  ])("finds %s", (_, latitude, longitude, id) => {
    const result = nearestPlaceTo(latitude, longitude);
    expect(result.kind).toBe("found");
    expect(result.kind === "found" && result.place.id).toBe(id);
  });

  it("finds nothing in the middle of the Atlantic", () => {
    expect(nearestPlaceTo(40, -40).kind).toBe("none");
  });
});
