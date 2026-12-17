import { describe, expect, it } from "vitest";
import { nearestPlaceTo } from "./nearbyPlace";

describe("nearestPlaceTo", () => {
  it.each([
    ["London", 51.52, -0.1, "london"],
    ["Belfast", 54.6, -5.93, "belfast"],
    ["Istanbul, Diyanet's place being the timetable's", 41.01, 28.97, "istanbul"],
    ["Jeddah", 21.54, 39.17, "saudi:74"],
  ])("finds %s", (_, latitude, longitude, id) => {
    const result = nearestPlaceTo(latitude, longitude);
    expect(result.kind).toBe("found");
    expect(result.kind === "found" && result.place.id).toBe(id);
  });

  it("finds nothing in the middle of the Atlantic", () => {
    expect(nearestPlaceTo(40, -40).kind).toBe("none");
  });
});
